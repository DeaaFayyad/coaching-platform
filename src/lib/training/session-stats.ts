import { setVolumeKg, type ExerciseType } from "./exercise-types";

/** A set as the finish screen and the history pages see it. */
export interface StatSet {
  exerciseId: string;
  reps: number | null;
  weightKg: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
  isWarmup: boolean;
}

export interface StatExercise {
  id: string;
  name: string;
  /** One of our twelve broad groups ('chest', 'quads', ...). */
  muscleGroup: string;
  type: ExerciseType;
}

export interface SessionTotals {
  /** Working sets (warm-ups are not counted). */
  sets: number;
  reps: number;
  /** kg x reps over the working sets of exercises where that means something. */
  volumeKg: number;
  durationSeconds: number;
  distanceM: number;
}

const working = (s: StatSet) => !s.isWarmup;
const done = (s: StatSet) => (s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0 || (s.distanceM ?? 0) > 0;

export function sessionTotals(sets: StatSet[], exercises: Map<string, StatExercise>): SessionTotals {
  const t: SessionTotals = { sets: 0, reps: 0, volumeKg: 0, durationSeconds: 0, distanceM: 0 };
  for (const s of sets.filter((x) => working(x) && done(x))) {
    t.sets += 1;
    t.reps += s.reps ?? 0;
    t.durationSeconds += s.durationSeconds ?? 0;
    t.distanceM += s.distanceM ?? 0;
    t.volumeKg += setVolumeKg(exercises.get(s.exerciseId)?.type ?? "weight_reps", { weightKg: s.weightKg, reps: s.reps, durationSeconds: s.durationSeconds ?? null, distanceM: s.distanceM ?? null });
  }
  t.volumeKg = Math.round(t.volumeKg * 10) / 10;
  return t;
}

export interface MuscleVolume {
  group: string;
  sets: number;
  volumeKg: number;
}

/** Working sets and lifted kg per muscle group, biggest first, for the finish screen's graph. */
export function muscleVolume(sets: StatSet[], exercises: Map<string, StatExercise>): MuscleVolume[] {
  const by = new Map<string, MuscleVolume>();
  for (const s of sets.filter((x) => working(x) && done(x))) {
    const e = exercises.get(s.exerciseId);
    const group = e?.muscleGroup ?? "full_body";
    const g = by.get(group) ?? { group, sets: 0, volumeKg: 0 };
    g.sets += 1;
    g.volumeKg += setVolumeKg(e?.type ?? "weight_reps", { weightKg: s.weightKg, reps: s.reps, durationSeconds: s.durationSeconds ?? null, distanceM: s.distanceM ?? null });
    by.set(group, g);
  }
  return [...by.values()].map((g) => ({ ...g, volumeKg: Math.round(g.volumeKg * 10) / 10 })).sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg || a.group.localeCompare(b.group));
}

/** Seconds between two instants; never negative. */
export function workoutSeconds(startedAt: string | number | Date, endedAt: string | number | Date): number {
  return Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000));
}

/** "1 h 05 min", "42 min", "3 min 20 s": for the finish screen and history. */
export function describeWorkoutTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m >= 5) return `${m} min`;
  return m > 0 ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`;
}
