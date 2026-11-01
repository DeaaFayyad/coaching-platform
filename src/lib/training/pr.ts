/**
 * Personal-record detection (DECISIONS.md D-018). Pure functions: no I/O, fully unit tested.
 *
 *  - max_weight: heaviest load lifted for at least one rep.
 *  - est_1rm:    Epley estimate, only for sets of 1-12 reps (beyond that the estimate is unreliable).
 *  - max_reps:   most reps with no added load, only for bodyweight exercises.
 *
 * Warm-up sets never count. A PR must strictly beat the previous best (ties are not PRs). The first value
 * ever recorded for an exercise+type is a *baseline*: stored, but not celebrated.
 */
export type PrType = "max_weight" | "est_1rm" | "max_reps";

export const PR_TYPES: readonly PrType[] = ["max_weight", "est_1rm", "max_reps"];
export const EST_1RM_MAX_REPS = 12;

export interface LoggedSet {
  exerciseId: string;
  weightKg: number | null;
  reps: number | null;
  isWarmup: boolean;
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

export function detectPrs(sets: LoggedSet[], prior: PriorBests, isBodyweight: (exerciseId: string) => boolean): DetectedPr[] {
  // Best candidate per exercise + type within this session, remembering first-seen order for stable output.
  const order: string[] = [];
  const candidates = new Map<string, { exerciseId: string; type: PrType; value: number }>();
  const offer = (exerciseId: string, type: PrType, value: number) => {
    const key = `${exerciseId}|${type}`;
    const current = candidates.get(key);
    if (!current) {
      order.push(key);
      candidates.set(key, { exerciseId, type, value });
    } else if (value > current.value) {
      current.value = value;
    }
  };

  for (const set of sets) {
    if (set.isWarmup) continue;
    const reps = set.reps;
    if (reps === null || !Number.isFinite(reps) || reps < 1) continue;
    const weight = set.weightKg;
    if (weight !== null && weight > 0) {
      offer(set.exerciseId, "max_weight", round(weight, 2));
      const e1rm = estimate1RM(weight, reps);
      if (e1rm !== null) offer(set.exerciseId, "est_1rm", e1rm);
    } else if (isBodyweight(set.exerciseId)) {
      offer(set.exerciseId, "max_reps", reps);
    }
  }

  const detected: DetectedPr[] = [];
  for (const key of order) {
    const c = candidates.get(key)!;
    const previous = prior[c.exerciseId]?.[c.type];
    if (previous === undefined) {
      detected.push({ exerciseId: c.exerciseId, type: c.type, value: c.value, previousValue: null, isBaseline: true });
    } else if (c.value > previous) {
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
    if (current === undefined || r.value > current) bucket[r.type] = r.value;
  }
  return out;
}

/** Human label, e.g. "New 1RM estimate: 112.5 kg". */
export function describePr(type: PrType, value: number): string {
  if (type === "max_reps") return `Most reps: ${value}`;
  const kg = `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(value)} kg`;
  return type === "est_1rm" ? `Estimated 1RM: ${kg}` : `Heaviest lift: ${kg}`;
}
