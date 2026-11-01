import { ATWATER } from "./config";

export interface MacroSplit {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

/**
 * Share of energy from protein, carbs and fat (4/4/9 kcal per gram), as whole percentages that always
 * add to 100 (largest-remainder rounding). Null when there is nothing to split.
 */
export function macroSplit(n: { proteinG: number; carbsG: number; fatG: number }): MacroSplit | null {
  const kcal = [n.proteinG * ATWATER.protein, n.carbsG * ATWATER.carbs, n.fatG * ATWATER.fat];
  const total = kcal[0] + kcal[1] + kcal[2];
  if (!(total > 0)) return null;
  const exact = kcal.map((k) => (k / total) * 100);
  const floors = exact.map(Math.floor);
  let leftover = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (leftover <= 0) break;
    floors[i] += 1;
    leftover -= 1;
  }
  return { proteinPct: floors[0], carbsPct: floors[1], fatPct: floors[2] };
}
