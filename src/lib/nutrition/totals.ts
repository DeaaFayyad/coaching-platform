import { MEALS, ZERO_NUTRIENTS, type MealType, type Nutrients, type Targets } from "./types";

const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;

function sumNullable(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length === 0 ? null : round1(present.reduce((a, b) => a + b, 0));
}

/** Adds nutrients up. Optional nutrients (fibre, sugar, sodium) stay null only if no item reported them. */
export function sumNutrients(list: Nutrients[]): Nutrients {
  if (list.length === 0) return { ...ZERO_NUTRIENTS };
  return {
    kcal: round1(list.reduce((a, n) => a + n.kcal, 0)),
    proteinG: round1(list.reduce((a, n) => a + n.proteinG, 0)),
    carbsG: round1(list.reduce((a, n) => a + n.carbsG, 0)),
    fatG: round1(list.reduce((a, n) => a + n.fatG, 0)),
    fibreG: sumNullable(list.map((n) => n.fibreG)),
    sugarG: sumNullable(list.map((n) => n.sugarG)),
    sodiumMg: sumNullable(list.map((n) => n.sodiumMg)),
  };
}

export interface DiaryEntryNutrients extends Nutrients {
  meal: MealType;
}

export interface DayTotals {
  total: Nutrients;
  byMeal: Record<MealType, Nutrients>;
  entryCount: number;
}

export function dailyTotals(entries: DiaryEntryNutrients[]): DayTotals {
  const byMeal = Object.fromEntries(MEALS.map((m) => [m, sumNutrients(entries.filter((e) => e.meal === m))])) as Record<MealType, Nutrients>;
  return { total: sumNutrients(entries), byMeal, entryCount: entries.length };
}

export interface Remaining {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Target minus eaten. Negative means over target. */
export function remaining(targets: Targets, total: Nutrients): Remaining {
  return {
    kcal: round1(targets.kcal - total.kcal),
    proteinG: round1(targets.proteinG - total.proteinG),
    carbsG: round1(targets.carbsG - total.carbsG),
    fatG: round1(targets.fatG - total.fatG),
  };
}
