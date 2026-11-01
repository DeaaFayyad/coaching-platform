import { OUTLIER_LIMITS } from "./config";
import type { Nutrients } from "./types";

export type OutlierLimits = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export interface OutlierResult {
  isOutlier: boolean;
  /** Which limits were exceeded, e.g. "kcal". */
  exceeded: ("kcal" | "proteinG" | "carbsG" | "fatG")[];
}

/** Is a single diary entry implausibly large (often a typo: 1000 g instead of 100 g)? */
export function detectOutlier(n: Pick<Nutrients, "kcal" | "proteinG" | "carbsG" | "fatG">, limits: OutlierLimits = OUTLIER_LIMITS): OutlierResult {
  const exceeded = (["kcal", "proteinG", "carbsG", "fatG"] as const).filter((k) => n[k] > limits[k]);
  return { isOutlier: exceeded.length > 0, exceeded };
}
