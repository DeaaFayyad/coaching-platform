import "server-only";
import { join } from "node:path";
import { demoMode } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createMockProvider, type MockProvider } from "./mock";
import { createBucketStore } from "./mock-store-supabase";
import { createMuxProvider } from "./mux";
import type { ProviderName, VideoProvider } from "./types";

export type VideoMode = ProviderName | "off";

interface ModeEnv {
  VIDEO_PROVIDER?: ProviderName;
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
}

/**
 * Which provider is in use. VIDEO_PROVIDER wins; unset means Mux when its keys are there, the mock on a developer's machine,
 * and no video at all otherwise: a live site must not quietly keep clients' videos on a temporary disk (D-223).
 */
export function videoMode(env: ModeEnv, production: boolean): VideoMode {
  const hasMux = Boolean(env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET);
  if (env.VIDEO_PROVIDER === "mock") return "mock";
  if (env.VIDEO_PROVIDER === "mux") return hasMux ? "mux" : "off";
  if (hasMux) return "mux";
  return production ? "off" : "mock";
}

let mock: MockProvider | undefined;
export function getMockProvider(): MockProvider {
  if (mock) return mock;
  const env = getServerEnv();
  const processingMs = env.VIDEO_MOCK_PROCESSING_MS ?? 800;
  // The public demo's host has no lasting disk, so the stand-in keeps its files in a private bucket there.
  mock = demoMode()
    ? createMockProvider({ store: createBucketStore(createAdminClient(), env.SUPABASE_SERVICE_ROLE_KEY), processingMs })
    : createMockProvider({ dir: env.VIDEO_MOCK_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), ".video-mock"), processingMs });
  return mock;
}

let mux: VideoProvider | undefined;
function getMuxProvider(): VideoProvider | null {
  const env = getServerEnv();
  if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET) return null;
  mux ??= createMuxProvider({
    tokenId: env.MUX_TOKEN_ID,
    tokenSecret: env.MUX_TOKEN_SECRET,
    signingKeyId: env.MUX_SIGNING_KEY_ID,
    signingPrivateKey: env.MUX_SIGNING_PRIVATE_KEY,
    webhookSecret: env.MUX_WEBHOOK_SECRET,
    restrictionId: env.MUX_PLAYBACK_RESTRICTION_ID,
  });
  return mux;
}

export const currentVideoMode = (): VideoMode => videoMode(getServerEnv(), process.env.NODE_ENV === "production");

/** The provider new videos go to, or null when video isn't set up. */
export function getVideoProvider(): VideoProvider | null {
  const mode = currentVideoMode();
  return mode === "off" ? null : mode === "mock" ? getMockProvider() : getMuxProvider();
}

/** The provider that holds a video already stored, which may not be today's choice. Mock videos need the mock to be on. */
export function providerFor(name: string): VideoProvider | null {
  if (name === "mux") return getMuxProvider();
  return name === "mock" && currentVideoMode() === "mock" ? getMockProvider() : null;
}
