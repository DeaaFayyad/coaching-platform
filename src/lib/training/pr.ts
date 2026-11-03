/**
 * Personal-record detection (DECISIONS.md D-018, extended by D-153). Pure functions: no I/O, fully unit tested.
 *
 * What can be a record depends on the exercise's type (src/lib/training/exercise-types.ts):
 *  - max_weight:      heaviest load for at least one rep (or, for a carry, for at least a second).
 *  - est_1rm:         Epley estimate, only for sets of 1-12 reps (beyond that the estimate is unreliable).
 *  - best_set_volume: the biggest kg x reps in one set.
 *  - max_reps:        most reps with no added load (bodyweight, weighted and assisted bodyweight).
 *  - min_assist:      the LEAST assistance for at least one rep (assisted bodyweight; lower is better).
 *  - max_duration / max_distance: the longest time or the furthest distance.
 *
 * Warm-up sets never count. A record must strictly beat the previous best (ties are not records). The first value ever
 * recorded for an exercise+type is a *baseline*: stored, but not celebrated.
 */
import type { ExerciseType } from "./exercise-types";

export type PrType = "max_weight" | "est_1rm" | "max_reps" | "best_set_volume" | "max_duration" | "max_distance" | "min_assist";

export const PR_TYPES: readonly PrType[] = ["max_weight", "est_1rm", "max_reps", "best_set_volume", "max_duration", "max_distance", "min_assist"];
export const EST_1RM_MAX_REPS = 12;

/** For these a SMALLER number is the better one. */
const LOWER_IS_BETTER: ReadonlySet<PrType> = new Set(["min_assist"]);
export const isBetter = (type: PrType, candidate: number, previous: number): boolean => (LOWER_IS_BETTER.has(type) ? candidate < previous : candidate > previous);

export interface LoggedSet {
  exerciseId: string;
  weightKg: number | null;
  reps: number | null;
  isWarmup: boolean;
  durationSeconds?: number | null;
  distanceM?: number | null;
}

/** Best value so far per exercise and PR type (from the PR ledger). */
export type PriorBests = Record<string, Partial<Record<PrType, number>>>;

export interface DetectedPr {
  exerciseId: string;
  type: PrType;
  value: number;
  previousValue: number | null;
  isBaseline: boolean;
}

const round = (value: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(value * f) / f;
};

/** Epley: w x (1 + reps/30). A single rep is its own 1RM. Null when the estimate isn't meaningful. */
export function estimate1RM(weightKg: number, reps: number): number | null {
  if (!(weightKg > 0) || !Number.isInteger(reps) || reps < 1 || reps > EST_1RM_MAX_REPS) return null;
  return round(reps === 1 ? weightKg : weightKg * (1 + reps / 30), 1);
}

const positive = (n: number | null | undefined): n is number => n !== null && n !== undefined && Number.isFinite(n) && n > 0;

/**
 * `typeOf` says how each exercise is logged. A plain `(id) => boolean` ("is it bodyweight?") is still accepted, for callers
 * written before exercise types existed.
 */
export function detectPrs(sets: LoggedSet[], prior: PriorBests, typeOf: ((exerciseId: string) => ExerciseType) | ((exerciseId: string) => boolean)): DetectedPr[] {
  const resolve = (id: string): ExerciseType => {
    const t = (typeOf as (id: string) => ExerciseType | boolean)(id);
    return typeof t === "boolean" ? (t ? "bodyweight_reps" : "weight_reps") : t;
  };
  // Best candidate per exercise + type within this session, remembering first-seen order for stable output.
  const order: string[] = [];
  const candidates = new Map<string, { exerciseId: string; type: PrType; value: number }>();
  const offer = (exerciseId: string, type: PrType, value: number) => {
    const key = `${exerciseId}|${type}`;
    const current = candidates.get(key);
    if (!current) {
      order.push(key);
      candidates.set(key, { exerciseId, type, value });
    } else if (isBetter(type, value, current.value)) {
      current.value = value;
    }
  };

  for (const set of sets) {
    if (set.isWarmup) continue;
    const id = set.exerciseId;
    const reps = set.reps !== null && Number.isFinite(set.reps) && set.reps >= 1 ? set.reps : null;
    const weight = positive(set.weightKg) ? set.weightKg : null;
    const seconds = positive(set.durationSeconds) ? Math.round(set.durationSeconds) : null;
    const metres = positive(set.distanceM) ? set.distanceM : null;

    switch (resolve(id)) {
      case "weight_reps":
        if (reps !== null && weight !== null) {
          offer(id, "max_weight", round(weight, 2));
          const e1rm = estimate1RM(weight, reps);
          if (e1rm !== null) offer(id, "est_1rm", e1rm);
          offer(id, "best_set_volume", round(weight * reps, 1));
        }
        break;
      case "bodyweight_reps":
        // Before types existed a bodyweight exercise with a load was treated like any loaded lift; that is kept.
        if (reps !== null) {
          if (weight !== null) {
            offer(id, "max_weight", round(weight, 2));
            const e1rm = estimate1RM(weight, reps);
            if (e1rm !== null) offer(id, "est_1rm", e1rm);
          } else offer(id, "max_reps", reps);
        }
        break;
      case "weighted_bodyweight":
        if (reps !== null) {
          offer(id, "max_reps", reps);
          if (weight !== null) {
            offer(id, "max_weight", round(weight, 2));
            offer(id, "best_set_volume", round(weight * reps, 1));
          }
        }
        break;
      case "assisted_bodyweight":
        if (reps !== null) {
          offer(id, "max_reps", reps);
          // Zero assistance is a real (and the best) value; no assistance recorded means we don't know, so no record.
          if (set.weightKg !== null && Number.isFinite(set.weightKg) && set.weightKg >= 0) offer(id, "min_assist", round(set.weightKg, 2));
        }
        break;
      case "duration":
        if (seconds !== null) offer(id, "max_duration", seconds);
        break;
      case "distance_duration":
        if (metres !== null) offer(id, "max_distance", round(metres, 1));
        if (seconds !== null) offer(id, "max_duration", seconds);
        break;
      case "weight_duration":
        if (seconds !== null) {
          offer(id, "max_duration", seconds);
          if (weight !== null) offer(id, "max_weight", round(weight, 2));
        }
        break;
    }
  }

  const detected: DetectedPr[] = [];
  for (const key of order) {
    const c = candidates.get(key)!;
    const previous = prior[c.exerciseId]?.[c.type];
    if (previous === undefined) {
      detected.push({ exerciseId: c.exerciseId, type: c.type, value: c.value, previousValue: null, isBaseline: true });
    } else if (isBetter(c.type, c.value, previous)) {
      detected.push({ exerciseId: c.exerciseId, type: c.type, value: c.value, previousValue: previous, isBaseline: false });
    }
  }
  return detected;
}

/** Fold ledger rows into the current best per exercise + type. */
export function foldBests(rows: { exercise_id: string; type: PrType; value: number }[]): PriorBests {
  const out: PriorBests = {};
  for (const r of rows) {
    const bucket = (out[r.exercise_id] ??= {});
    const current = bucket[r.type];
    if (current === undefined || isBetter(r.type, r.value, current)) bucket[r.type] = r.value;
  }
  return out;
}

const kgText = (v: number) => `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(v)} kg`;
const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = Math.round(seconds % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const distanceText = (m: number) => (m >= 1000 ? `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(m / 1000)} km` : `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(m)} m`);

/** Human label, e.g. "Estimated 1RM: 112.5 kg". */
export function describePr(type: PrType, value: number): string {
  switch (type) {
    case "max_reps":
      return `Most reps: ${value}`;
    case "est_1rm":
      return `Estimated 1RM: ${kgText(value)}`;
    case "best_set_volume":
      return `Best set: ${kgText(value)} lifted`;
    case "max_duration":
      return `Longest time: ${clock(value)}`;
    case "max_distance":
      return `Furthest: ${distanceText(value)}`;
    case "min_assist":
      return `Least assistance: ${kgText(value)}`;
    default:
      return `Heaviest lift: ${kgText(value)}`;
  }
}

export interface RecordRow {
  exerciseId: string;
  type: PrType;
  value: number;
  achievedOn: string;
}

/** One exercise's latest records, with every kind it has set shown together. */
export interface ExerciseRecord {
  exerciseId: string;
  /** The most recent date any of these was set. */
  achievedOn: string;
  maxWeight: number | null;
  est1rm: number | null;
  maxReps: number | null;
  bestSetVolume?: number | null;
  maxDuration?: number | null;
  maxDistance?: number | null;
  minAssist?: number | null;
}

/**
 * Records newest-first in, one row per exercise out (newest exercise first). "Heaviest lift" and "Estimated 1RM"
 * for the same exercise are one thing to a person, so they share a row instead of listing the lift twice.
 */
export function groupRecordsByExercise(rows: RecordRow[]): ExerciseRecord[] {
  const byExercise = new Map<string, ExerciseRecord>();
  for (const r of rows) {
    const g: ExerciseRecord = byExercise.get(r.exerciseId) ?? { exerciseId: r.exerciseId, achievedOn: r.achievedOn, maxWeight: null, est1rm: null, maxReps: null };
    if (r.achievedOn > g.achievedOn) g.achievedOn = r.achievedOn;
    // The newest value of each kind wins (the input is newest first).
    if (r.type === "max_weight" && g.maxWeight === null) g.maxWeight = r.value;
    if (r.type === "est_1rm" && g.est1rm === null) g.est1rm = r.value;
    if (r.type === "max_reps" && g.maxReps === null) g.maxReps = r.value;
    if (r.type === "best_set_volume" && g.bestSetVolume == null) g.bestSetVolume = r.value;
    if (r.type === "max_duration" && g.maxDuration == null) g.maxDuration = r.value;
    if (r.type === "max_distance" && g.maxDistance == null) g.maxDistance = r.value;
    if (r.type === "min_assist" && g.minAssist == null) g.minAssist = r.value;
    byExercise.set(r.exerciseId, g);
  }
  return [...byExercise.values()].sort((a, b) => (a.achievedOn < b.achievedOn ? 1 : a.achievedOn > b.achievedOn ? -1 : 0));
}

/** "Heaviest 60 kg · Est. 1RM 68 kg", "Most reps 12", "Longest 1:30". */
export function describeRecord(r: Pick<ExerciseRecord, "maxWeight" | "est1rm" | "maxReps"> & Partial<Pick<ExerciseRecord, "bestSetVolume" | "maxDuration" | "maxDistance" | "minAssist">>): string {
  const parts: string[] = [];
  if (r.maxWeight !== null) parts.push(`Heaviest ${kgText(r.maxWeight)}`);
  if (r.est1rm !== null) parts.push(`Est. 1RM ${kgText(r.est1rm)}`);
  if (r.maxReps !== null) parts.push(`Most reps ${r.maxReps}`);
  if (r.minAssist != null) parts.push(`Least assistance ${kgText(r.minAssist)}`);
  if (r.maxDuration != null) parts.push(`Longest ${clock(r.maxDuration)}`);
  if (r.maxDistance != null) parts.push(`Furthest ${distanceText(r.maxDistance)}`);
  return parts.join(" · ");
}
