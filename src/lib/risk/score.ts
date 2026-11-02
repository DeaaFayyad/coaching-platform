import { RISK_CONFIG, RISK_CONFIG_VERSION, type RiskLevel } from "./config";
import { ALL_SIGNALS, type RiskInput, type SignalResult } from "./signals";

export interface RiskResult {
  /** 0-100. */
  score: number;
  level: RiskLevel;
  /** Only the signals that added points, biggest first. This is what gets stored and explained. */
  signals: Pick<SignalResult, "id" | "points" | "detail">[];
  /** The two biggest reasons in plain words, built from counts only. Empty when nothing is wrong. */
  reason: string;
  configVersion: string;
}

export function levelFor(score: number): RiskLevel {
  const l = RISK_CONFIG.levels;
  return score >= l.critical ? "critical" : score >= l.high ? "high" : score >= l.medium ? "medium" : "low";
}

/** Rule-based churn risk. No AI, no randomness: the same input always gives the same score and the same words. */
export function scoreClient(input: RiskInput): RiskResult {
  const contributing = ALL_SIGNALS.map((s) => s(input))
    .filter((s) => s.applicable && s.points > 0)
    .sort((a, b) => b.points - a.points);
  const score = Math.min(100, Math.round(contributing.reduce((sum, s) => sum + s.points, 0)));
  return {
    score,
    level: levelFor(score),
    signals: contributing.map(({ id, points, detail }) => ({ id, points, detail })),
    reason: contributing.slice(0, 2).map((s) => s.detail).join(" · "),
    configVersion: RISK_CONFIG_VERSION,
  };
}

export const RISK_LABELS: Record<RiskLevel, string> = { low: "On track", medium: "Watch", high: "At risk", critical: "Needs attention" };
