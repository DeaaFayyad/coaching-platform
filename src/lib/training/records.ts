import { estimate1RM } from "./pr";
import { setVolumeKg, type ExerciseType } from "./exercise-types";

/** One set from history, with the day it happened. */
export interface HistorySet {
  exerciseId: string;
  sessionId: string;
  performedOn: string;
  reps: number | null;
  weightKg: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
  isWarmup: boolean;
}

export interface Best<T = number> {
  value: T;
  on: string;
}

export interface RepRecord {
  reps: number;
  kg: number;
  on: string;
}

/** Everything a person has done best at one exercise, worked out from their sets (not from the ledger, so it is always complete). */
export interface ExerciseRecords {
  exerciseId: string;
  heaviest: (Best & { reps: number }) | null;
  best1rm: Best | null;
  bestSetVolume: Best | null;
  bestSessionVolume: Best | null;
  longestSeconds: Best | null;
  furthestMetres: Best | null;
  /** The heaviest weight lifted for exactly 1, 2, 3 ... 12 reps. Rep counts never done are left out. */
  byReps: RepRecord[];
  sessions: number;
}

const MAX_REP_TABLE = 12;
const better = <T extends Best>(current: T | null, candidate: T): T => (current === null || candidate.value > current.value ? candidate : current);

export function buildRecords(sets: HistorySet[], typeOf: (exerciseId: string) => ExerciseType): ExerciseRecords[] {
  const byExercise = new Map<string, HistorySet[]>();
  for (const s of sets) if (!s.isWarmup) byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);

  const out: ExerciseRecords[] = [];
  for (const [exerciseId, list] of byExercise) {
    const type = typeOf(exerciseId);
    const r: ExerciseRecords = { exerciseId, heaviest: null, best1rm: null, bestSetVolume: null, bestSessionVolume: null, longestSeconds: null, furthestMetres: null, byReps: [], sessions: new Set(list.map((s) => s.sessionId)).size };
    const sessionVolume = new Map<string, Best>();
    const repBest = new Map<number, RepRecord>();
    for (const s of list) {
      const weight = s.weightKg !== null && s.weightKg > 0 ? s.weightKg : null;
      const reps = s.reps !== null && s.reps >= 1 ? s.reps : null;
      if (weight !== null && reps !== null && (type === "weight_reps" || type === "weighted_bodyweight")) {
        if (r.heaviest === null || weight > r.heaviest.value) r.heaviest = { value: weight, reps, on: s.performedOn };
        if (type === "weight_reps") {
          const e = estimate1RM(weight, reps);
          if (e !== null) r.best1rm = better(r.best1rm, { value: e, on: s.performedOn });
        }
        const vol = setVolumeKg(type, { weightKg: weight, reps, durationSeconds: null, distanceM: null });
        r.bestSetVolume = better(r.bestSetVolume, { value: vol, on: s.performedOn });
        const cur = sessionVolume.get(s.sessionId);
        sessionVolume.set(s.sessionId, { value: Math.round(((cur?.value ?? 0) + vol) * 10) / 10, on: s.performedOn });
        if (reps <= MAX_REP_TABLE) {
          const prev = repBest.get(reps);
          if (!prev || weight > prev.kg) repBest.set(reps, { reps, kg: weight, on: s.performedOn });
        }
      }
      if (s.durationSeconds && s.durationSeconds > 0) r.longestSeconds = better(r.longestSeconds, { value: s.durationSeconds, on: s.performedOn });
      if (s.distanceM && s.distanceM > 0) r.furthestMetres = better(r.furthestMetres, { value: s.distanceM, on: s.performedOn });
    }
    for (const v of sessionVolume.values()) r.bestSessionVolume = better(r.bestSessionVolume, v);
    r.byReps = [...repBest.values()].sort((a, b) => a.reps - b.reps);
    out.push(r);
  }
  return out;
}
