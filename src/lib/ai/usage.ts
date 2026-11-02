import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UsageSummary } from "./limits";
import type { UsageEntry } from "./runner-core";

type Db = SupabaseClient<Database>;

/**
 * The usage log is written by the server only (no end-user INSERT policy exists), so a coach can read what they've
 * used but can't rewrite it to get around a limit. This is the one file in lib/ai allowed to hold the service-role
 * client, and it can do nothing but append to ai_usage (D-089).
 */
export async function logUsage(coachId: string, entry: UsageEntry): Promise<void> {
  const { error } = await createAdminClient().from("ai_usage").insert({
    coach_id: coachId,
    client_id: entry.clientId,
    feature: entry.feature,
    model: entry.model.slice(0, 80),
    input_tokens: entry.usage.inputTokens,
    output_tokens: entry.usage.outputTokens,
    cache_read_tokens: entry.usage.cacheReadTokens,
    cost_usd: entry.costUsd,
    outcome: entry.outcome,
    latency_ms: Math.max(0, Math.round(entry.latencyMs)),
  });
  if (error) throw error;
}

/** First instant of the current calendar month (UTC): the window the monthly token budget counts over. */
export const monthStart = (now: Date = new Date()): string => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

interface RawSummary {
  requests_last_hour?: number;
  requests_last_day?: number;
  requests_this_month?: number;
  tokens_this_month?: number | string;
  cost_usd_this_month?: number | string;
}

/** What this coach has used. Runs as the caller, so RLS means a coach can only ever see their own numbers. */
export async function usageSummary(db: Db, coachId: string, now: Date = new Date()): Promise<UsageSummary> {
  const { data, error } = await db.rpc("ai_usage_summary", { p_coach_id: coachId, p_month_start: monthStart(now) });
  if (error) throw error;
  const r = (data ?? {}) as RawSummary;
  return {
    requestsLastHour: Number(r.requests_last_hour ?? 0),
    requestsLastDay: Number(r.requests_last_day ?? 0),
    requestsThisMonth: Number(r.requests_this_month ?? 0),
    tokensThisMonth: Number(r.tokens_this_month ?? 0),
    costUsdThisMonth: Number(r.cost_usd_this_month ?? 0),
  };
}
