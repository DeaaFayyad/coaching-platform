export interface Limits {
  perHour: number;
  perDay: number;
  monthlyTokens: number;
}

export interface UsageSummary {
  requestsLastHour: number;
  requestsLastDay: number;
  requestsThisMonth: number;
  tokensThisMonth: number;
  costUsdThisMonth: number;
}

/** A coach can tighten their limits below the deployment's ceilings, never raise them above. */
export function effectiveLimits(coach: Limits, ceilings: Limits): Limits {
  return { perHour: Math.min(coach.perHour, ceilings.perHour), perDay: Math.min(coach.perDay, ceilings.perDay), monthlyTokens: Math.min(coach.monthlyTokens, ceilings.monthlyTokens) };
}

export type LimitResult = { ok: true } | { ok: false; reason: "hourly" | "daily" | "budget"; message: string };

/** Checked before every model call. The messages are what a coach reads in the app. */
export function checkLimits(usage: UsageSummary, limits: Limits): LimitResult {
  if (usage.requestsLastHour >= limits.perHour) return { ok: false, reason: "hourly", message: "You've reached this hour's AI limit. It frees up again soon, and everything else still works." };
  if (usage.requestsLastDay >= limits.perDay) return { ok: false, reason: "daily", message: "You've reached today's AI limit. It resets tomorrow, and everything else still works." };
  if (usage.tokensThisMonth >= limits.monthlyTokens) return { ok: false, reason: "budget", message: "This month's AI budget is used up. You can raise it in Settings, up to the deployment's ceiling." };
  return { ok: true };
}
