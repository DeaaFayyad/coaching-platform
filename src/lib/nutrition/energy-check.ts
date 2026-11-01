import { ATWATER, ENERGY_CHECK_CONFIG } from "./config";

export interface EnergyCheckInput {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Quick-add entries often have calories but no macros; those can't be checked. */
  isQuickAdd?: boolean;
}

export type EnergyCheckResult =
  | { status: "ok"; expectedKcal: number; diffPct: number }
  | { status: "mismatch"; expectedKcal: number; diffPct: number }
  | { status: "skipped"; reason: "too_small" | "no_macros" };

/**
 * Do the logged calories agree with the macros? Flags when kcal differs from 4P + 4C + 9F by more than
 * the tolerance (10 % of the logged kcal). Advisory only: alcohol (7 kcal/g) and fibre legitimately trip it.
 */
export function energyCheck(entry: EnergyCheckInput, config: { tolerance: number; minKcal: number } = ENERGY_CHECK_CONFIG): EnergyCheckResult {
  if (entry.kcal < config.minKcal) return { status: "skipped", reason: "too_small" };
  const hasMacros = entry.proteinG > 0 || entry.carbsG > 0 || entry.fatG > 0;
  if (entry.isQuickAdd && !hasMacros) return { status: "skipped", reason: "no_macros" };

  const expectedKcal = entry.proteinG * ATWATER.protein + entry.carbsG * ATWATER.carbs + entry.fatG * ATWATER.fat;
  const diffPct = Math.abs(entry.kcal - expectedKcal) / entry.kcal;
  return { status: diffPct > config.tolerance ? "mismatch" : "ok", expectedKcal: Math.round(expectedKcal), diffPct };
}
