import { plural } from "@/lib/format/plural";
import type { ProgramTree } from "./tree";

/**
 * "Ready to add weight?" for a coach. Plain rules over a client's own sets: when they have reached the top of the planned rep range on
 * every set at the same weight in each of their last two sessions, without it being a grind, suggest the next small step up. It only
 * ever suggests going up, never down, and only the coach can approve it (which sets the plan's target from this week on).
 */
export interface ProgressionExercise {
  exerciseId: string;
  name: string;
  equipment: string;
  exerciseType: string;
  /** The plan's rep range as the coach wrote it: "8-10", "8", "6-8". */
  reps: string;
  targetRpe: number | null;
  targetLoadKg: number | null;
}

export interface RecentSets {
  performedOn: string;
  sets: { weightKg: number | null; reps: number | null; rpe: number | null; isWarmup: boolean }[];
}

export interface Progression {
  /** Stable, so one the coach dismissed or approved does not come back. */
  key: string;
  exerciseId: string;
  name: string;
  fromKg: number;
  toKg: number;
  reason: string;
}

/** The smallest sensible jump for each kind of equipment; null where loading by weight does not apply. */
export const STEP_KG: Record<string, number | null> = { barbell: 2.5, dumbbell: 2, kettlebell: 4, machine: 2.5, cable: 2.5, bodyweight: null, band: null, other: null };

/** "8-10" -> 10, "8" -> 8; anything that is not a plain number or range ("AMRAP", "to failure") -> null. */
export function topOfRange(reps: string): number | null {
  const m = /^\s*(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*$/i.exec(reps);
  if (!m) return null;
  const top = Number(m[2] ?? m[1]);
  return top >= 1 && top <= 50 ? top : null;
}

const SESSIONS_NEEDED = 2;
const same = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** `recent` is the client's finished sessions with this exercise, newest first. */
export function suggestProgression(ex: ProgressionExercise, recent: RecentSets[]): Progression | null {
  const step = STEP_KG[ex.equipment] ?? null;
  const top = topOfRange(ex.reps);
  if (ex.exerciseType !== "weight_reps" || step === null || top === null || recent.length < SESSIONS_NEEDED) return null;
  const rpeLimit = ex.targetRpe ?? 9;

  let weight: number | null = null;
  let setsAtWeight = 0;
  for (const session of recent.slice(0, SESSIONS_NEEDED)) {
    const working = session.sets.filter((s) => !s.isWarmup && (s.weightKg ?? 0) > 0 && s.reps !== null);
    if (working.length === 0) return null;
    const heaviest = Math.max(...working.map((s) => s.weightKg as number));
    const atTop = working.filter((s) => same(s.weightKg as number, heaviest));
    if (atTop.length < 2) return null;
    if (atTop.some((s) => (s.reps as number) < top || (s.rpe !== null && s.rpe > rpeLimit))) return null;
    if (weight !== null && !same(weight, heaviest)) return null;
    weight = heaviest;
    if (session === recent[0]) setsAtWeight = atTop.length;
  }
  if (weight === null) return null;
  const toKg = Math.round((weight + step) * 100) / 100;
  if (ex.targetLoadKg !== null && ex.targetLoadKg >= toKg) return null;
  return {
    key: `${ex.exerciseId}:${toKg}`,
    exerciseId: ex.exerciseId,
    name: ex.name,
    fromKg: weight,
    toKg,
    reason: `Reached ${plural(top, "rep")} on all ${plural(setsAtWeight, "set")} at ${weight} kg in each of their last two sessions.`,
  };
}

export function suggestProgressions(items: { exercise: ProgressionExercise; recent: RecentSets[] }[]): Progression[] {
  return items.flatMap((i) => suggestProgression(i.exercise, i.recent) ?? []).sort((a, b) => a.name.localeCompare(b.name));
}

/** The ids of the plan rows to update when a coach approves: this exercise, in this week and every later one. */
export function targetRowIds(tree: ProgramTree, fromWeek: number, exerciseId: string): string[] {
  return tree.weeks.flatMap((w, i) => (i >= fromWeek ? w.days.flatMap((d) => d.exercises.filter((e) => e.exercise_id === exerciseId).map((e) => e.id)) : []));
}
