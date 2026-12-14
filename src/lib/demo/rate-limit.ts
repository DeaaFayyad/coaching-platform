import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { getServerEnv } from "@/lib/env.server";
import { log } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEMO_RATE_LIMITS, type DemoCategory } from "./policy";

/**
 * Fixed-window rate limits for the public demo. Sensitive actions are counted in the database (shared by every server
 * instance); ordinary saving is counted in memory. If the database can't be asked, the memory count stands in, so a fault
 * never removes the limit altogether. No address is stored: visitors are keyed by a keyed hash of it.
 */
const memory = new Map<string, { window: number; hits: number }>();

export function takeInMemory(key: string, max: number, windowSeconds: number, now = Date.now()): boolean {
  const window = Math.floor(now / 1000 / windowSeconds);
  const seen = memory.get(key);
  const hits = seen && seen.window === window ? seen.hits + 1 : 1;
  // A flood of different visitors must not grow this without end.
  if (memory.size > 5000) memory.clear();
  memory.set(key, { window, hits });
  return hits <= max;
}

export function visitorKey(address: string, secret: string): string {
  return createHmac("sha256", secret).update(`demo-visitor|${address}`).digest("hex").slice(0, 24);
}

async function take(bucket: string, [max, windowSeconds]: [number, number], shared: boolean): Promise<boolean> {
  if (!shared) return takeInMemory(bucket, max, windowSeconds);
  const { data, error } = await createAdminClient().rpc("take_demo_rate_limit", { p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds });
  if (error) {
    log.warn("demo.rate_limit_unavailable", { code: error.code ?? "unknown" });
    return takeInMemory(bucket, max, windowSeconds);
  }
  return data;
}

/** True if this visitor may do one more of `category` now. */
export async function takeDemoLimit(category: DemoCategory): Promise<boolean> {
  const h = await headers();
  // Vercel sets this header itself, replacing anything the visitor sent.
  const address = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const visitor = visitorKey(address, getServerEnv().SUPABASE_SERVICE_ROLE_KEY);
  const limits = DEMO_RATE_LIMITS[category];
  const shared = category !== "write";
  // The visitor's own limit first, so someone over it can't use up everyone's.
  return (await take(`${category}:${visitor}`, limits.visitor, shared)) && (await take(`${category}:all`, limits.everyone, shared));
}
