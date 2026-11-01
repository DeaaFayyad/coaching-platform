/**
 * Tunable thresholds for nutrition checks and adherence (DECISIONS.md D-016, D-017).
 * Kept in one place so a coach-facing explanation and the code can't drift apart.
 */
export const ADHERENCE_CONFIG = {
  /** Share of the daily score from each metric. Sums to 1. */
  weights: { kcal: 0.4, protein: 0.3, carbs: 0.15, fat: 0.15 },
  /** A day only counts as "logged" with at least this many kcal (filters out a single logged coffee). */
  minKcalForLoggedDay: 500,
  /**
   * How far from a target (as a fraction of it) scores zero. At 0.5, being 10 % off scores 80 %, 25 % off scores 50 %,
   * and half the target or double it scores 0. Steep on purpose: a client eating 25 % over target should not read as "doing fine".
   */
  zeroDeviation: 0.5,
} as const;

export const ENERGY_CHECK_CONFIG = {
  /** Flag when logged kcal differs from 4P + 4C + 9F by more than this fraction of the logged kcal. */
  tolerance: 0.1,
  /** Tiny entries (a black coffee, a stock cube) are not worth checking. */
  minKcal: 50,
} as const;

export const OUTLIER_LIMITS = {
  /** A single diary entry above any of these is flagged for a second look. */
  kcal: 2000,
  proteinG: 150,
  carbsG: 400,
  fatG: 150,
} as const;

/** Kilocalories per gram used by the energy check and macro split (Atwater general factors). */
export const ATWATER = { protein: 4, carbs: 4, fat: 9 } as const;
