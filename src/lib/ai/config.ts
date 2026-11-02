import "server-only";
import { getServerEnv } from "@/lib/env.server";
import type { Limits } from "./limits";

/** Used when AI_MODEL is unset: the current Opus. Any model works if it's in pricing.ts (otherwise its cost is simply not estimated). */
export const DEFAULT_MODEL = "claude-opus-5-5";

export interface AiConfig {
  provider: "anthropic" | "mock";
  /** True when calls can be made: a key is set, or the demo mock is selected. */
  configured: boolean;
  models: { main: string; fast: string };
  ceilings: Limits;
  refusalFallback: boolean;
}

export function aiConfig(): AiConfig {
  const env = getServerEnv();
  const main = env.AI_MODEL ?? DEFAULT_MODEL;
  return {
    provider: env.AI_PROVIDER,
    configured: env.AI_PROVIDER === "mock" || Boolean(env.ANTHROPIC_API_KEY),
    models: { main, fast: env.AI_MODEL_FAST ?? main },
    ceilings: { perHour: env.AI_MAX_REQUESTS_PER_HOUR ?? 60, perDay: env.AI_MAX_REQUESTS_PER_DAY ?? 300, monthlyTokens: env.AI_MAX_MONTHLY_TOKENS ?? 5_000_000 },
    refusalFallback: env.AI_REFUSAL_FALLBACK !== "0",
  };
}
