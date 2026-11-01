import type { Nutrients } from "./types";

export interface Serving {
  /** The amount the nutrient values are quoted for, in the food's own unit (e.g. 100 g, 1 piece). */
  servingSize: number;
  nutrients: Nutrients;
}

const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;
const scaleNullable = (v: number | null, factor: number) => (v === null ? null : round1(v * factor));

/**
 * Nutrients for `quantity` of a food, where `quantity` is in the food's serving unit
 * (grams for a "per 100 g" food, pieces for a "per piece" food). Values are rounded to 0.1.
 */
export function scaleNutrients(serving: Serving, quantity: number): Nutrients {
  if (!Number.isFinite(quantity) || quantity < 0) throw new RangeError("quantity must be a non-negative number");
  if (!(serving.servingSize > 0)) throw new RangeError("servingSize must be positive");
  const factor = quantity / serving.servingSize;
  const n = serving.nutrients;
  return {
    kcal: round1(n.kcal * factor),
    proteinG: round1(n.proteinG * factor),
    carbsG: round1(n.carbsG * factor),
    fatG: round1(n.fatG * factor),
    fibreG: scaleNullable(n.fibreG, factor),
    sugarG: scaleNullable(n.sugarG, factor),
    sodiumMg: scaleNullable(n.sodiumMg, factor),
  };
}
