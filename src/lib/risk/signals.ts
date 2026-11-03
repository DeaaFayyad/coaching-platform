import { plural } from "@/lib/format/plural";
import { addDays, daysBetween, type YMD } from "@/lib/format/au";
import { isOverdue } from "@/lib/checkins/schedule";
import { isStalled, weightTrend, type WeightPoint } from "@/lib/progress/moving-average";
import { RISK_CONFIG, type SignalId } from "./config";
import { sentimentOf } from "./sentiment";

export type GoalType = "lose" | "gain" | "maintain" | "performance";

/** Everything the risk engine looks at, already reduced to plain values by the data layer. */
export interface RiskInput {
  today: YMD;
  /** When the client started (clients.start_date). */
  clientSince: YMD;
  goalType: GoalType | null;
  checkIns: { dueOn: YMD; state: "pending" | "submitted" | "missed" }[];
  /** One entry per day food was looked at; days with no entry count as not logged. `adherence` is 0-100 or null (no targets). */
  foodDays: { date: YMD; logged: boolean; adherence: number | null }[];
  weights: WeightPoint[];
  /** Local date of the client's latest message to the coach, or null if they have never written. */
  lastClientMessageOn: YMD | null;
  /** The client's own words from the last few weeks (messages and free-text check-in answers). Only used for the sentiment word count. */
  recentClientTexts: string[];
  /**
   * Dates only, for quick logs the client shared with their coach (never how a day went, never a private one). Absent when the
   * caller couldn't read them: the signal then stays out of the score.
   */
  quickLogs?: { lastOn: YMD | null; days: number };
  /** Dates only, for events the client caused in the app. Absent when unknown. */
  appUse?: { lastActiveOn: YMD | null; activeDays: number };
}

export interface SignalResult {
  id: SignalId;
  /** False when there is not enough history to judge; contributes nothing. */
  applicable: boolean;
  /** 0-1. */
  strength: number;
  /** Points added to the score (weight x strength, rounded to 1 decimal). */
  points: number;
  /** A sentence made only of counts and dates, never of the client's words. */
  detail: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const none = (id: SignalId): SignalResult => ({ id, applicable: false, strength: 0, points: 0, detail: "" });
const result = (id: SignalId, strength: number, detail: string): SignalResult => {
  const s = clamp01(strength);
  return { id, applicable: true, strength: s, points: round1(RISK_CONFIG.weights[id] * s), detail: s > 0 ? detail : "" };
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const tenure = (i: RiskInput) => daysBetween(i.clientSince, i.today);

export function missedCheckIns(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.checkIns;
  const closed = i.checkIns
    .filter((ci) => ci.dueOn <= i.today && ci.dueOn >= addDays(i.today, -c.lookbackDays))
    .filter((ci) => ci.state !== "pending" || isOverdue(ci.dueOn, i.today))
    .sort((a, b) => (a.dueOn < b.dueOn ? 1 : -1))
    .slice(0, c.closedToConsider);
  if (closed.length === 0) return none("missedCheckIns");
  const missed = closed.filter((ci) => ci.state !== "submitted").length;
  return result("missedCheckIns", missed / c.missedForFull, `Missed ${missed} of the last ${closed.length} check-in${closed.length === 1 ? "" : "s"}`);
}

export function missedLogs(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.logs;
  if (tenure(i) < c.minTenureDays) return none("missedLogs");
  const days: YMD[] = [];
  for (let back = c.windowDays; back >= 1; back--) {
    const d = addDays(i.today, -back);
    if (d >= i.clientSince) days.push(d);
  }
  if (days.length < c.minTenureDays) return none("missedLogs");
  const logged = new Set(i.foodDays.filter((d) => d.logged).map((d) => d.date));
  const loggedCount = days.filter((d) => logged.has(d)).length;
  const unlogged = days.length - loggedCount;
  const full = Math.max(c.toleranceDays + 1, Math.min(c.fullAtUnlogged, days.length));
  return result("missedLogs", (unlogged - c.toleranceDays) / (full - c.toleranceDays), `Logged food on ${loggedCount} of the last ${plural(days.length, "day")}`);
}

export function adherenceDrop(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.adherence;
  const scored = i.foodDays.filter((d): d is { date: YMD; logged: true; adherence: number } => d.logged && d.adherence !== null);
  const recentFrom = addDays(i.today, -c.recentDays);
  const baselineFrom = addDays(recentFrom, -c.baselineDays);
  const recent = scored.filter((d) => d.date >= recentFrom && d.date < i.today).map((d) => d.adherence);
  if (recent.length < c.minRecentLogged) return none("adherenceDrop");
  const baseline = scored.filter((d) => d.date >= baselineFrom && d.date < recentFrom).map((d) => d.adherence);

  const recentMean = Math.round(mean(recent));
  const low = (c.lowFloor - recentMean) / c.lowForFull;
  let drop = 0;
  let baselineMean: number | null = null;
  if (baseline.length >= c.minBaselineLogged) {
    baselineMean = Math.round(mean(baseline));
    drop = (baselineMean - recentMean - c.dropTolerance) / (c.dropForFull - c.dropTolerance);
  }
  const detail = baselineMean !== null && drop >= low ? `Food adherence averaged ${recentMean}% this week, down from ${baselineMean}%` : `Food adherence averaged ${recentMean}% this week`;
  return result("adherenceDrop", Math.max(low, drop), detail);
}

export function weightOffTrack(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.weight;
  if (i.goalType !== "lose" && i.goalType !== "gain" && i.goalType !== "maintain") return none("weightOffTrack");
  const { change14 } = weightTrend(i.weights);
  if (change14 === null) return none("weightOffTrack");
  const kg = (v: number) => `${Math.abs(v).toFixed(1)} kg`;

  if (i.goalType === "maintain") {
    const s = (Math.abs(change14) - c.maintainToleranceKg) / (c.maintainFullAtKg - c.maintainToleranceKg);
    return result("weightOffTrack", s, `Weight ${change14 > 0 ? "up" : "down"} ${kg(change14)} over 2 weeks while maintaining`);
  }
  const wrong = i.goalType === "lose" ? change14 : -change14; // positive = moving the wrong way
  const s = (wrong - c.toleranceKg) / (c.fullAtKg - c.toleranceKg);
  if (s > 0) return result("weightOffTrack", s, `Weight ${change14 > 0 ? "up" : "down"} ${kg(change14)} over 2 weeks while aiming to ${i.goalType}`);
  if (isStalled(i.weights, i.today)) return result("weightOffTrack", c.stalledStrength, "Weight hasn't moved in 3 weeks");
  return result("weightOffTrack", 0, "");
}

export function messageSilence(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.silence;
  if (i.lastClientMessageOn === null) {
    if (tenure(i) < c.neverMessagedMinTenureDays) return none("messageSilence");
    return result("messageSilence", c.neverMessagedStrength, "Hasn't sent a message yet");
  }
  const days = daysBetween(i.lastClientMessageOn, i.today);
  return result("messageSilence", (days - c.startsAfterDays) / (c.fullAtDays - c.startsAfterDays), `No message from them for ${plural(days, "day")}`);
}

/**
 * Someone who was sharing quick logs and has stopped. Looks at dates only: what a log said, including an off day, never
 * enters, and a client who logs "Just for me" is not counted at all, so only a habit that visibly lapsed adds points.
 */
export function quickLogSilence(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.quickLogs;
  const q = i.quickLogs;
  if (!q || q.lastOn === null || q.days < c.minDays) return none("quickLogSilence");
  const days = daysBetween(q.lastOn, i.today);
  return result("quickLogSilence", (days - c.startsAfterDays) / (c.fullAtDays - c.startsAfterDays), `Hasn't shared a quick log for ${plural(days, "day")}`);
}

/** Someone who was using the app regularly and has not opened it. Dates only. */
export function appInactivity(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.appUse;
  const u = i.appUse;
  if (!u || u.lastActiveOn === null || u.activeDays < c.minActiveDays) return none("appInactivity");
  const days = daysBetween(u.lastActiveOn, i.today);
  return result("appInactivity", (days - c.startsAfterDays) / (c.fullAtDays - c.startsAfterDays), `Hasn't opened the app for ${plural(days, "day")}`);
}

export function negativeSentiment(i: RiskInput): SignalResult {
  const c = RISK_CONFIG.sentiment;
  const s = sentimentOf(i.recentClientTexts);
  if (s.words < c.minWords) return none("negativeSentiment");
  return result("negativeSentiment", s.score / c.fullAtScore, "Recent messages and check-ins read as low");
}

export const ALL_SIGNALS: ((i: RiskInput) => SignalResult)[] = [missedCheckIns, missedLogs, adherenceDrop, weightOffTrack, messageSilence, negativeSentiment, quickLogSilence, appInactivity];
