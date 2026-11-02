import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env.server";
import type { Database } from "@/lib/db/types";
import { log } from "@/lib/logger";
import { aiConfig, type AiConfig } from "./config";
import { effectiveLimits, type Limits } from "./limits";
import { AiRunner } from "./runner-core";
import { insightStore } from "./store";
import { AnthropicTransport } from "./transport/anthropic";
import { createMockTransport } from "./transport/mock";
import type { LlmTransport } from "./transport/types";
import { logUsage, usageSummary } from "./usage";

type Db = SupabaseClient<Database>;

export interface CoachAiSettings {
  enabled: boolean;
  disclosedAt: string | null;
  limits: Limits;
  digestsEnabled: boolean;
}

const DEFAULT_SETTINGS: CoachAiSettings = { enabled: false, disclosedAt: null, limits: { perHour: 30, perDay: 150, monthlyTokens: 2_000_000 }, digestsEnabled: true };

/** The coach's AI settings, or the safe defaults (AI off) when they have never opened the page. */
export async function getAiSettings(db: Db, coachId: string): Promise<CoachAiSettings> {
  const { data, error } = await db.from("coach_settings").select("ai_enabled, ai_disclosed_at, max_requests_per_hour, max_requests_per_day, monthly_token_budget, digests_enabled").eq("coach_id", coachId).maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULT_SETTINGS;
  return { enabled: data.ai_enabled, disclosedAt: data.ai_disclosed_at, limits: { perHour: data.max_requests_per_hour, perDay: data.max_requests_per_day, monthlyTokens: data.monthly_token_budget }, digestsEnabled: data.digests_enabled };
}

let transport: LlmTransport | undefined;
export function getTransport(config: AiConfig = aiConfig()): LlmTransport | null {
  if (!config.configured) return null;
  if (!transport) transport = config.provider === "mock" ? createMockTransport() : new AnthropicTransport(getServerEnv().ANTHROPIC_API_KEY as string, config.refusalFallback);
  return transport;
}

export type Availability = { ok: true } | { ok: false; reason: "not_configured" | "disabled" | "client_excluded"; message: string };

export const AVAILABILITY_MESSAGES = {
  not_configured: "AI isn't set up on this deployment.",
  disabled: "AI is switched off. You can turn it on in Settings.",
  client_excluded: "AI is switched off for this client.",
} as const;

/** Whether AI may run for this coach (and, if given, this client). The single front door every feature uses. */
export async function aiAvailability(db: Db, coachId: string, clientId?: string, settings?: CoachAiSettings): Promise<Availability> {
  if (!aiConfig().configured) return { ok: false, reason: "not_configured", message: AVAILABILITY_MESSAGES.not_configured };
  const s = settings ?? (await getAiSettings(db, coachId));
  if (!s.enabled) return { ok: false, reason: "disabled", message: AVAILABILITY_MESSAGES.disabled };
  if (clientId) {
    const { data } = await db.from("client_private").select("ai_excluded").eq("client_id", clientId).maybeSingle();
    if (data?.ai_excluded) return { ok: false, reason: "client_excluded", message: AVAILABILITY_MESSAGES.client_excluded };
  }
  return { ok: true };
}

export interface AiRuntime {
  runner: AiRunner;
  config: AiConfig;
  settings: CoachAiSettings;
}

/** A runner bound to one coach: their limits (tightened below the deployment ceilings), their usage log, their insights. */
export function createRuntime(db: Db, coachId: string, settings: CoachAiSettings): AiRuntime | null {
  const config = aiConfig();
  const t = getTransport(config);
  if (!t) return null;
  const runner = new AiRunner({
    transport: t,
    usage: { summary: () => usageSummary(db, coachId), log: (entry) => logUsage(coachId, entry) },
    insights: insightStore(db, coachId),
    limits: effectiveLimits(settings.limits, config.ceilings),
    log: (event, ctx) => log.info(event, ctx),
  });
  return { runner, config, settings };
}
