import { plural } from "@/lib/format/plural";
import type { WeekResult } from "./consistency";

/**
 * "Wins this week": up to three, picked by a fixed order of what is most worth saying: a new PR, a new milestone, a week that
 * hit its target, volume up, a habit going well. A flat patch still gets a real win from the lower categories, and the last
 * resort is a never-reset total. There is no way for this to return nothing, and no win is ever phrased as a comparison with
 * anyone but the client's own past.
 */
export type WinKind = "pr" | "milestone" | "week_hit" | "volume_up" | "habit" | "other";

export interface Win {
  /** Stable and unique within one list: titles are not (two lifts can be called the same thing). */
  id: string;
  kind: WinKind;
  title: string;
  detail: string;
}

export interface WinInput {
  /** Newest first, one per exercise per day. */
  newPrs: { exerciseId: string; exerciseName: string; summary: string }[];
  /** Milestones from the last seven days other than PRs (those are shown as PRs). */
  newMilestones: { key: string; title: string; detail: string }[];
  week: WeekResult | null;
  streakWeeks: number;
  volume: { up: boolean; pct: number };
  /** The habit going best this week: days it was met out of the last seven. */
  bestHabit: { name: string; daysMet: number } | null;
  sessionsThisWeek: number;
  foodDaysLogged: number;
  checkInSentThisWeek: boolean;
  comebackThisWeek: boolean;
  totalSessions: number;
  weeksWithCoach: number;
}

export const MAX_WINS = 3;

export function pickWins(i: WinInput): Win[] {
  const ranked: Win[] = [];
  if (i.comebackThisWeek) ranked.push({ id: "comeback", kind: "milestone", title: "Welcome back", detail: "You got back to it. That's the hardest session." });
  // One win per lift however many days it went up: the latest, and how many times.
  const lifts = new Map<string, { exerciseName: string; summary: string; count: number }>();
  for (const p of i.newPrs) {
    const seen = lifts.get(p.exerciseId);
    if (seen) seen.count += 1;
    else lifts.set(p.exerciseId, { exerciseName: p.exerciseName, summary: p.summary, count: 1 });
  }
  for (const [exerciseId, p] of [...lifts].slice(0, 2)) ranked.push({ id: `pr:${exerciseId}`, kind: "pr", title: `New PR: ${p.exerciseName}`, detail: p.count > 1 ? `${p.count} new bests this week. Latest: ${p.summary}` : p.summary });
  for (const m of i.newMilestones.slice(0, 2)) ranked.push({ id: `milestone:${m.key}`, kind: "milestone", title: m.title, detail: m.detail });
  if (i.week && (i.week.state === "hit" || i.week.state === "current_hit" || i.week.state === "repaired")) {
    ranked.push({ id: "week", kind: "week_hit", title: i.week.state === "repaired" ? "You made up for a short week" : "You hit your week", detail: `${i.week.done} of ${i.week.planned} planned sessions${i.streakWeeks >= 2 ? `, ${i.streakWeeks} good weeks in a row` : ""}.` });
  }
  if (i.volume.up) ranked.push({ id: "volume", kind: "volume_up", title: "More work than your recent weeks", detail: `Training volume is up ${i.volume.pct}% on your recent average.` });
  if (i.bestHabit && i.bestHabit.daysMet >= 4) ranked.push({ id: "habit", kind: "habit", title: `${i.bestHabit.name} on ${i.bestHabit.daysMet} of 7 days`, detail: "Small things, done often." });
  // Real, modest wins from what was simply done. These keep a flat week from looking empty.
  if (i.sessionsThisWeek > 0) ranked.push({ id: "trained", kind: "other", title: i.sessionsThisWeek === 1 ? "You trained this week" : `You trained ${i.sessionsThisWeek} times this week`, detail: "Every session counts." });
  if (i.foodDaysLogged >= 3) ranked.push({ id: "food", kind: "other", title: `You logged your food on ${plural(i.foodDaysLogged, "day")}`, detail: "That's what makes the numbers useful." });
  if (i.checkInSentThisWeek) ranked.push({ id: "checkin", kind: "other", title: "You sent your check-in", detail: "Your coach can plan with real information." });
  // Never empty: a total that only ever goes up.
  if (ranked.length === 0) {
    ranked.push(
      i.totalSessions > 0
        ? { id: "total", kind: "other", title: `${i.totalSessions} ${i.totalSessions === 1 ? "workout" : "workouts"} done with your coach`, detail: "That doesn't go away." }
        : { id: "total", kind: "other", title: `Week ${i.weeksWithCoach} and you're here`, detail: "Starting is the hard part, and you've started." },
    );
  }
  return ranked.slice(0, MAX_WINS);
}
