import { addDays, daysBetween, weekStart, type YMD } from "@/lib/format/au";
import type { WeightPoint } from "@/lib/progress/moving-average";
import type { PrType } from "@/lib/training/pr";
import { activityState, comebacks, evaluateWeeks, streakFrom, type Activity, type Streak, type WeekInput, type WeekResult } from "./consistency";
import { counters as buildCounters, type Counters } from "./counters";
import { heatmap, type HeatCell } from "./heatmap";
import { detectMilestones, newMilestones, type Milestone } from "./milestones";
import { nextMilestones, type NextMilestone } from "./next-milestone";
import { buildThenNow, rangeStart, rowFromSeries, type PhotoRef, type RangeKey, type SeriesPoint, type ThenNow, type ThenNowRow } from "./snapshot";
import { keyLift, liftChange, prTimeline, type LiftChange, type LiftPoint, type PrRow } from "./strength";
import { journey, type Journey } from "./timeline";
import { volumeUp } from "./volume";
import { pickWins, type Win } from "./wins";

export type HeadlineMetric = "strength" | "consistency" | "body" | "nutrition" | "habits";

/** What the database gives the hub, reduced to plain values. Everything below this is pure. */
export interface HubRaw {
  today: YMD;
  startDate: YMD;
  /** Sessions a week in the active program, and when it began. Null when there is none. */
  program: { plannedPerWeek: number; startDate: YMD } | null;
  training: { sessions: { date: YMD; kg: number; sets: number }[]; lifts: { exercise_id: string; date: YMD; e1rm: number; top: number }[] };
  exerciseNames: Map<string, string>;
  records: { exerciseId: string; type: PrType; value: number; achievedOn: YMD; isBaseline: boolean }[];
  weights: WeightPoint[];
  bodySeries: SeriesPoint[];
  photos: PhotoRef[];
  checkInDates: YMD[];
  firstMealOn: YMD | null;
  foodWeeks: { weekStart: YMD; daysLogged: number; adherencePct: number | null }[];
  bestHabit: { name: string; daysMet: number } | null;
  existingMilestoneKeys: Set<string>;
  headline: HeadlineMetric[];
  range: RangeKey;
  customFrom?: YMD;
}

export interface LiftSummary {
  exerciseId: string;
  name: string;
  points: LiftPoint[];
  change: LiftChange | null;
}

export interface HubComputed {
  journey: Journey;
  counters: Counters;
  weeks: WeekResult[];
  streak: Streak;
  activity: Activity;
  /** A return after two weeks or more, in the last seven days. */
  comebackThisWeek: boolean;
  heat: HeatCell[][];
  thisWeek: { done: number; planned: number; needed: number };
  detected: Milestone[];
  /** Milestones found now that the database doesn't have yet. */
  fresh: Milestone[];
  wins: Win[];
  thenNow: ThenNow;
  lifts: LiftSummary[];
  keyLiftId: string | null;
  prs: PrRow[];
  next: NextMilestone[];
  foodWeeks: HubRaw["foodWeeks"];
}

export const HUB_WEEKS = 12;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function weeklyInputs(raw: HubRaw): WeekInput[] {
  const first = weekStart(raw.startDate);
  const thisWeek = weekStart(raw.today);
  const doneBy = new Map<YMD, number>();
  for (const s of raw.training.sessions) doneBy.set(weekStart(s.date), (doneBy.get(weekStart(s.date)) ?? 0) + 1);
  const out: WeekInput[] = [];
  for (let w = first; w <= thisWeek; w = addDays(w, 7)) {
    const planned = raw.program && w >= weekStart(raw.program.startDate) ? raw.program.plannedPerWeek : 0;
    out.push({ weekStart: w, planned, done: doneBy.get(w) ?? 0 });
  }
  return out;
}

export function assembleHub(raw: HubRaw): HubComputed {
  const { today, startDate } = raw;
  const sessionDates = raw.training.sessions.map((s) => s.date);

  // Consistency
  const allWeeks = evaluateWeeks(weeklyInputs(raw), today);
  const streak = streakFrom(allWeeks);
  const current = allWeeks[allWeeks.length - 1] ?? null;
  const cs = buildCounters({ completedSessions: raw.training.sessions.length, sets: [], checkInsSubmitted: raw.checkInDates.length, startDate, today });
  const totals: Counters = { ...cs, totalKgLifted: Math.round(sum(raw.training.sessions.map((s) => s.kg))) };

  // Strength
  const byExercise = new Map<string, LiftPoint[]>();
  for (const l of raw.training.lifts) byExercise.set(l.exercise_id, [...(byExercise.get(l.exercise_id) ?? []), { date: l.date, est1rm: Number(l.e1rm), topWeightKg: Number(l.top) }]);
  for (const pts of byExercise.values()) pts.sort((a, b) => a.date.localeCompare(b.date));
  const key = keyLift(byExercise);
  const lifts: LiftSummary[] = [...byExercise]
    .filter(([, pts]) => pts.length >= 2)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([exerciseId, points]) => ({ exerciseId, name: raw.exerciseNames.get(exerciseId) ?? "Exercise", points, change: liftChange(points) }));
  const allPrs = prTimeline(raw.records, raw.exerciseNames, today);
  const prs = allPrs.slice(0, 10);

  // Milestones: PR milestones are one per exercise per day, whichever kinds of record that day set.
  const realPrs = raw.records.filter((r) => !r.isBaseline && r.type !== "best_set_volume");
  const prDays = new Map<string, { id: string; exerciseName: string; achievedOn: YMD }>();
  for (const r of realPrs) prDays.set(`${r.exerciseId}:${r.achievedOn}`, { id: `${r.exerciseId}:${r.achievedOn}`, exerciseName: raw.exerciseNames.get(r.exerciseId) ?? "Exercise", achievedOn: r.achievedOn });
  const detected = detectMilestones({
    today,
    startDate,
    sessions: raw.training.sessions.map((s) => ({ performedOn: s.date, kgLifted: s.kg })),
    checkInDates: raw.checkInDates,
    firstMealOn: raw.firstMealOn,
    prs: [...prDays.values()],
    weeks: allWeeks,
  });
  const fresh = newMilestones(detected, raw.existingMilestoneKeys);

  // Wins this week
  const weekAgo = addDays(today, -6);
  const weeklyKg = new Map<YMD, number>();
  for (const s of raw.training.sessions) weeklyKg.set(weekStart(s.date), (weeklyKg.get(weekStart(s.date)) ?? 0) + s.kg);
  const comebackThisWeek = comebacks(sessionDates).some((c) => daysBetween(c.on, today) <= 7);
  const wins = pickWins({
    newPrs: allPrs.filter((p) => p.achievedOn >= weekAgo).map((p) => ({ exerciseId: p.exerciseId, exerciseName: p.exerciseName, summary: p.summary })),
    newMilestones: detected.filter((m) => m.achievedOn >= weekAgo && m.kind !== "pr" && m.kind !== "comeback").map((m) => ({ key: m.key, title: m.title, detail: m.detail })),
    week: current,
    streakWeeks: streak.weeks,
    volume: volumeUp(weeklyKg, weekStart(today)),
    bestHabit: raw.bestHabit,
    sessionsThisWeek: current?.done ?? 0,
    foodDaysLogged: raw.foodWeeks.length ? raw.foodWeeks[raw.foodWeeks.length - 1].daysLogged : 0,
    checkInSentThisWeek: raw.checkInDates.some((d) => d >= weekStart(today)),
    comebackThisWeek,
    totalSessions: totals.totalSessions,
    weeksWithCoach: totals.weeksWithCoach,
  });

  // Then vs Now
  const from = rangeStart(raw.range, today, startDate, raw.customFrom);
  // Only finished weeks: a week still in progress would always look like a dip.
  const thisWeek = weekStart(today);
  /** How often someone trains or logs food is shown here only when it holds or rises: a fall is not a result to put in front of them (the weekly consistency section and the coach's own panels cover it). */
  const unlessDown = (row: ThenNowRow | null) => (row && row.delta < 0 ? null : row);
  const rows = raw.headline.flatMap((m) => {
    if (m === "consistency") return [unlessDown(rowFromSeries("sessions", "Workouts a week", "", allWeeks.filter((w) => w.weekStart < thisWeek).map((w) => ({ date: w.weekStart, value: w.done })), from, today))];
    if (m === "body") return [rowFromSeries("waist", "Waist", "cm", raw.bodySeries, from, today)];
    if (m === "nutrition") return [unlessDown(rowFromSeries("food", "Days of food logged", "a week", raw.foodWeeks.filter((w) => w.weekStart < thisWeek).map((w) => ({ date: w.weekStart, value: w.daysLogged })), from, today))];
    return [];
  });
  const thenNow = buildThenNow({
    from,
    to: today,
    keyLift: key ? { name: raw.exerciseNames.get(key.exerciseId) ?? "Main lift", points: key.points } : null,
    weights: raw.weights,
    rows,
    photos: raw.photos,
  });

  const reached = new Set([...raw.existingMilestoneKeys, ...detected.map((m) => m.key)]);
  const latestKey = key ? key.points[key.points.length - 1] : null;
  const next = nextMilestones({
    daysIn: daysBetween(startDate, today),
    reachedKeys: reached,
    totalSessions: totals.totalSessions,
    totalKgLifted: totals.totalKgLifted,
    totalCheckIns: totals.totalCheckIns,
    keyLift: key && latestKey ? { name: raw.exerciseNames.get(key.exerciseId) ?? "lift", est1rm: Math.max(...key.points.slice(-3).map((p) => p.est1rm)) } : null,
  });

  return {
    journey: journey(startDate, today),
    counters: totals,
    weeks: allWeeks.slice(-HUB_WEEKS),
    streak,
    activity: activityState(sessionDates, today),
    comebackThisWeek,
    heat: heatmap(sessionDates, today, HUB_WEEKS),
    thisWeek: { done: current?.done ?? 0, planned: current?.planned ?? 0, needed: current?.needed ?? 0 },
    detected,
    fresh,
    wins,
    thenNow,
    lifts,
    keyLiftId: key?.exerciseId ?? null,
    prs,
    next,
    foodWeeks: raw.foodWeeks,
  };
}
