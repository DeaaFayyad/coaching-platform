import { plural } from "@/lib/format/plural";
import { addDays, daysBetween, type YMD } from "@/lib/format/au";
import { comebacks, streakReachedOn, type WeekResult } from "./consistency";

/**
 * Milestones are facts about what a client has done, found by code from their own history. Each has a stable KEY, and the
 * database holds one row per client per key, so a milestone can never be awarded twice however often this runs (D-122).
 * Everything here is worded as an achievement; there are no "missed" or "lost" milestones.
 */
export type MilestoneKind = "early" | "sessions" | "kg" | "streak" | "pr" | "checkpoint" | "comeback" | "checkins";

export interface Milestone {
  key: string;
  kind: MilestoneKind;
  title: string;
  detail: string;
  achievedOn: YMD;
  /** Higher is more worth celebrating. Used for ordering, not for hiding. */
  priority: number;
}

export const SESSION_STEPS = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000] as const;
export const KG_STEPS = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000] as const;
export const STREAK_STEPS = [2, 4, 8, 12, 26, 52] as const;
export const CHECKIN_STEPS = [5, 10, 25, 50] as const;
export const CHECKPOINT_DAYS = [30, 60, 90] as const;
/**
 * The first-steps milestones are about a person's first month. An old client's first RECORDED session or meal is just when
 * they started using the app, so it is not celebrated as a first, and "next up" stops offering first steps after this.
 */
export const EARLY_WINDOW_DAYS = 30;
export const EARLY_KEYS = ["early:first_workout", "early:first_checkin", "early:first_meal", "early:first_week", "early:first_pr"] as const;

export interface MilestoneInput {
  today: YMD;
  startDate: YMD;
  /** Completed sessions with the kg lifted in each. */
  sessions: { performedOn: YMD; kgLifted: number }[];
  checkInDates: YMD[];
  firstMealOn: YMD | null;
  /** Records that beat an earlier best (baselines excluded). */
  prs: { id: string; exerciseName: string; achievedOn: YMD }[];
  weeks: WeekResult[];
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

const nf = new Intl.NumberFormat("en-AU");

export function detectMilestones(i: MilestoneInput): Milestone[] {
  const out: Milestone[] = [];
  const add = (m: Milestone) => out.push(m);
  const sessions = [...i.sessions].sort((a, b) => a.performedOn.localeCompare(b.performedOn));

  // First steps: quick wins for the first week. Only real events from the first month count (see EARLY_WINDOW_DAYS).
  const early = (on: YMD) => daysBetween(i.startDate, on) <= EARLY_WINDOW_DAYS;
  if (sessions[0] && early(sessions[0].performedOn)) add({ key: "early:first_workout", kind: "early", title: "Your first workout", detail: "The hardest one is done.", achievedOn: sessions[0].performedOn, priority: 40 });
  const checkIns = [...i.checkInDates].sort();
  if (checkIns[0] && early(checkIns[0])) add({ key: "early:first_checkin", kind: "early", title: "Your first check-in", detail: "Your coach now has the picture they need.", achievedOn: checkIns[0], priority: 40 });
  if (i.firstMealOn && early(i.firstMealOn)) add({ key: "early:first_meal", kind: "early", title: "Your first meal logged", detail: "That's how the picture starts.", achievedOn: i.firstMealOn, priority: 40 });
  const weekOneEnd = addDays(i.startDate, 6);
  const activeInWeekOne = sessions.some((s) => s.performedOn <= weekOneEnd) || checkIns.some((d) => d <= weekOneEnd) || (i.firstMealOn !== null && i.firstMealOn <= weekOneEnd);
  if (daysBetween(i.startDate, i.today) >= 7 && activeInWeekOne) add({ key: "early:first_week", kind: "early", title: "Your first week done", detail: "A week in. The habit is forming.", achievedOn: addDays(i.startDate, 7), priority: 45 });
  const prs = [...i.prs].sort((a, b) => a.achievedOn.localeCompare(b.achievedOn));
  if (prs[0] && early(prs[0].achievedOn)) add({ key: "early:first_pr", kind: "early", title: "Your first PR", detail: `${prs[0].exerciseName}. The first of many.`, achievedOn: prs[0].achievedOn, priority: 50 });

  for (const n of SESSION_STEPS) if (sessions.length >= n) add({ key: `sessions:${n}`, kind: "sessions", title: `Your ${ordinal(n)} workout`, detail: `${plural(n, "session")} done.`, achievedOn: sessions[n - 1].performedOn, priority: 60 });

  let running = 0;
  const kgReached = new Map<number, YMD>();
  for (const s of sessions) {
    running += s.kgLifted;
    for (const n of KG_STEPS) if (running >= n && !kgReached.has(n)) kgReached.set(n, s.performedOn);
  }
  for (const [n, on] of kgReached) add({ key: `kg:${n}`, kind: "kg", title: `${nf.format(n)} kg lifted in total`, detail: "Every set added up.", achievedOn: on, priority: 50 });

  for (const n of CHECKIN_STEPS) if (checkIns.length >= n) add({ key: `checkins:${n}`, kind: "checkins", title: `${ordinal(n)} check-in`, detail: "Showing up for the conversation.", achievedOn: checkIns[n - 1], priority: 45 });

  for (const [n, on] of streakReachedOn(i.weeks)) if ((STREAK_STEPS as readonly number[]).includes(n)) add({ key: `streak:${n}`, kind: "streak", title: `${n} good weeks in a row`, detail: "Consistency is the whole game.", achievedOn: on, priority: 70 });

  for (const d of CHECKPOINT_DAYS) if (daysBetween(i.startDate, i.today) >= d) add({ key: `checkpoint:${d}`, kind: "checkpoint", title: `Day ${d} with your coach`, detail: "A look back at how far you've come.", achievedOn: addDays(i.startDate, d), priority: 55 });

  for (const p of prs) add({ key: `pr:${p.id}`, kind: "pr", title: `New PR: ${p.exerciseName}`, detail: "You lifted more than ever before.", achievedOn: p.achievedOn, priority: 90 });

  for (const c of comebacks(sessions.map((s) => s.performedOn))) {
    if (daysBetween(c.on, i.today) <= 30) add({ key: `comeback:${c.on}`, kind: "comeback", title: "Welcome back", detail: `Back in the gym after ${plural(Math.round(c.gapDays / 7), "week")}. That takes something.`, achievedOn: c.on, priority: 85 });
  }

  return out.sort((a, b) => (a.achievedOn < b.achievedOn ? 1 : a.achievedOn > b.achievedOn ? -1 : b.priority - a.priority));
}

/** Only the ones not already awarded: this is the idempotency. */
export const newMilestones = (detected: Milestone[], existingKeys: Set<string>): Milestone[] => detected.filter((m) => !existingKeys.has(m.key));
