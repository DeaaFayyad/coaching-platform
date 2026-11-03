import type { ExerciseType } from "./exercise-types";
import { detectPrs, describePr, type PrType, type PriorBests } from "./pr";

export interface LivePr {
  type: PrType;
  value: number;
  previous: number;
}

export interface TickedSet {
  weightKg: number | null;
  reps: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
  isWarmup: boolean;
}

/**
 * Did the set that was just ticked beat what this person has done before? `prior` is their best from earlier sessions;
 * `earlier` are the sets already ticked in this one, so a second set at the same weight is not "another" record. A first-ever
 * value is a baseline, never a celebration. Pure, so the same rule runs on the phone as it does when the workout is saved.
 */
export function livePrCheck(args: { type: ExerciseType; prior: Partial<Record<PrType, number>>; earlier: TickedSet[]; set: TickedSet }): LivePr[] {
  const id = "x";
  const toLogged = (s: TickedSet) => ({ exerciseId: id, weightKg: s.weightKg, reps: s.reps, isWarmup: s.isWarmup, durationSeconds: s.durationSeconds ?? null, distanceM: s.distanceM ?? null });
  // What was already beaten earlier in this session counts as the bar to clear.
  const bar: PriorBests = { [id]: { ...args.prior } };
  for (const p of detectPrs(args.earlier.map(toLogged), bar, () => args.type)) {
    if (!p.isBaseline) bar[id][p.type] = p.value;
  }
  return detectPrs([toLogged(args.set)], bar, () => args.type)
    .filter((p) => !p.isBaseline && p.previousValue !== null)
    .map((p) => ({ type: p.type, value: p.value, previous: p.previousValue as number }));
}

const order: PrType[] = ["max_weight", "est_1rm", "best_set_volume", "max_reps", "min_assist", "max_duration", "max_distance"];

/** One brief, kind line for a new record. Never a comparison with how it "should" have gone. */
export function livePrMessage(prs: LivePr[]): { title: string; detail: string } | null {
  if (prs.length === 0) return null;
  const sorted = [...prs].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return { title: sorted.length > 1 ? "New personal bests!" : "New personal best!", detail: sorted.map((p) => describePr(p.type, p.value)).join(" · ") };
}
