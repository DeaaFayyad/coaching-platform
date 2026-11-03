import { estimate1RM } from "./pr";
import { formatDistance, formatDuration, setVolumeKg, type ExerciseType } from "./exercise-types";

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
  /** The set with the most weight x reps in it, with what it was ("60 kg x 8" is 480). */
  bestSetVolume: (Best & { kg: number; reps: number }) | null;
  bestSessionVolume: Best | null;
  /** Most reps in one set, for bodyweight and bodyweight-plus-load work (a pull-up, a hanging leg raise). */
  bestReps: Best | null;
  /** Least help needed with reps done, for assisted work: lower is better, 0 is unassisted. */
  leastAssist: (Best & { reps: number }) | null;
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
    const r: ExerciseRecords = { exerciseId, heaviest: null, best1rm: null, bestSetVolume: null, bestSessionVolume: null, bestReps: null, leastAssist: null, longestSeconds: null, furthestMetres: null, byReps: [], sessions: new Set(list.map((s) => s.sessionId)).size };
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
        r.bestSetVolume = better(r.bestSetVolume, { value: vol, on: s.performedOn, kg: weight, reps });
        const cur = sessionVolume.get(s.sessionId);
        sessionVolume.set(s.sessionId, { value: Math.round(((cur?.value ?? 0) + vol) * 10) / 10, on: s.performedOn });
        if (reps <= MAX_REP_TABLE) {
          const prev = repBest.get(reps);
          if (!prev || weight > prev.kg) repBest.set(reps, { reps, kg: weight, on: s.performedOn });
        }
      }
      if (reps !== null && (type === "bodyweight_reps" || type === "weighted_bodyweight" || type === "assisted_bodyweight")) r.bestReps = better(r.bestReps, { value: reps, on: s.performedOn });
      if (reps !== null && type === "assisted_bodyweight") {
        const help = s.weightKg !== null && s.weightKg > 0 ? s.weightKg : 0;
        if (r.leastAssist === null || help < r.leastAssist.value) r.leastAssist = { value: help, on: s.performedOn, reps };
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

/** The best of one workout, in words, for the exercise sheet's history ("Best set (volume) 480 kg: 60 kg x 8"). Null when there is nothing to say. */
export function bestOfSession(type: ExerciseType, sets: { weightKg: number | null; reps: number | null; durationSeconds?: number | null; distanceM?: number | null }[]): string | null {
  const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
  const done = sets.filter((s) => (s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0 || (s.distanceM ?? 0) > 0);
  if (done.length === 0) return null;
  if (type === "weight_reps" || type === "weighted_bodyweight") {
    const top = done.filter((s) => (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0).sort((a, b) => (b.weightKg as number) * (b.reps as number) - (a.weightKg as number) * (a.reps as number))[0];
    if (top) return `Best set (volume) ${nf.format((top.weightKg as number) * (top.reps as number))} kg: ${nf.format(top.weightKg as number)} kg × ${top.reps}`;
  }
  if (type === "bodyweight_reps" || type === "weighted_bodyweight") {
    const reps = Math.max(0, ...done.map((s) => s.reps ?? 0));
    if (reps > 0) return `Most reps ${reps}`;
  }
  if (type === "assisted_bodyweight") {
    const best = [...done].filter((s) => (s.reps ?? 0) > 0).sort((a, b) => (a.weightKg ?? 0) - (b.weightKg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
    if (best) return `Least assistance ${nf.format(best.weightKg ?? 0)} kg × ${best.reps}`;
  }
  const furthest = Math.max(0, ...done.map((s) => s.distanceM ?? 0));
  if (furthest > 0) return `Furthest ${formatDistance(furthest)}`;
  const longest = Math.max(0, ...done.map((s) => s.durationSeconds ?? 0));
  if (longest > 0) return `Longest ${formatDuration(longest)}`;
  return null;
}
