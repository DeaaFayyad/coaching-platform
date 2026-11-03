import type { YMD } from "@/lib/format/au";
import { describeRecord, estimate1RM, groupRecordsByExercise, type PrType } from "@/lib/training/pr";

export interface SetPoint {
  exerciseId: string;
  date: YMD;
  weightKg: number | null;
  reps: number | null;
  isWarmup: boolean;
}

export interface LiftPoint {
  date: YMD;
  est1rm: number;
  topWeightKg: number;
}

/** For each exercise, one point per training day: the best estimated 1RM that day from working sets. Oldest first. */
export function liftSeries(sets: SetPoint[]): Map<string, LiftPoint[]> {
  const byExercise = new Map<string, Map<YMD, LiftPoint>>();
  for (const s of sets) {
    if (s.isWarmup || !s.weightKg || s.weightKg <= 0 || !s.reps || s.reps < 1) continue;
    const e1 = estimate1RM(s.weightKg, s.reps);
    if (e1 === null) continue;
    const days = byExercise.get(s.exerciseId) ?? new Map<YMD, LiftPoint>();
    const cur = days.get(s.date);
    days.set(s.date, { date: s.date, est1rm: Math.max(cur?.est1rm ?? 0, e1), topWeightKg: Math.max(cur?.topWeightKg ?? 0, s.weightKg) });
    byExercise.set(s.exerciseId, days);
  }
  return new Map([...byExercise].map(([id, days]) => [id, [...days.values()].sort((a, b) => a.date.localeCompare(b.date))]));
}

/** The lift to feature: the one done on the most days (ties go to the heavier). A person's "main lift" is the one they keep doing. */
export function keyLift(series: Map<string, LiftPoint[]>): { exerciseId: string; points: LiftPoint[] } | null {
  let best: { exerciseId: string; points: LiftPoint[] } | null = null;
  for (const [exerciseId, points] of series) {
    if (points.length < 2) continue; // one data point isn't a story yet
    if (!best || points.length > best.points.length || (points.length === best.points.length && points[points.length - 1].est1rm > best.points[best.points.length - 1].est1rm)) best = { exerciseId, points };
  }
  return best;
}

export interface LiftChange {
  then: number;
  now: number;
  delta: number;
}

/** First vs best-recent, so one off day doesn't read as a step back: "now" is the best of the last three sessions. */
export function liftChange(points: LiftPoint[]): LiftChange | null {
  if (points.length < 2) return null;
  const then = points[0].est1rm;
  const now = Math.max(...points.slice(-3).map((p) => p.est1rm));
  return { then, now, delta: Math.round((now - then) * 10) / 10 };
}

export interface PrRow {
  exerciseId: string;
  exerciseName: string;
  achievedOn: YMD;
  summary: string;
  isNew: boolean;
}

export const NEW_PR_DAYS = 14;

/** Records newest first, one row per exercise per day, flagged "new" for two weeks. Baselines (first-ever values) are not records. */
export function prTimeline(records: { exerciseId: string; type: PrType; value: number; achievedOn: YMD; isBaseline: boolean }[], names: Map<string, string>, today: YMD): PrRow[] {
  // The biggest single set is celebrated in the session summary, but is not a "personal record" for the progress story.
  const real = records.filter((r) => !r.isBaseline && r.type !== "best_set_volume");
  const byDay = new Map<string, typeof real>();
  for (const r of real) byDay.set(`${r.exerciseId}|${r.achievedOn}`, [...(byDay.get(`${r.exerciseId}|${r.achievedOn}`) ?? []), r]);
  const rows: PrRow[] = [];
  for (const [, group] of byDay) {
    const g = groupRecordsByExercise(group.map((r) => ({ exerciseId: r.exerciseId, type: r.type, value: r.value, achievedOn: r.achievedOn })))[0];
    const age = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${g.achievedOn}T00:00:00Z`)) / 86_400_000);
    rows.push({ exerciseId: g.exerciseId, exerciseName: names.get(g.exerciseId) ?? "Exercise", achievedOn: g.achievedOn, summary: describeRecord(g), isNew: age >= 0 && age <= NEW_PR_DAYS });
  }
  return rows.sort((a, b) => (a.achievedOn < b.achievedOn ? 1 : a.achievedOn > b.achievedOn ? -1 : a.exerciseName.localeCompare(b.exerciseName)));
}
