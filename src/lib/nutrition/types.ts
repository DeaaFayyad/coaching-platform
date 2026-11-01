/** Shared nutrition types. Everything numeric in this folder is deterministic code: AI never does this maths. */
export const SERVING_UNITS = ["g", "mL", "piece"] as const;
export type ServingUnit = (typeof SERVING_UNITS)[number];

export const MEALS = ["breakfast", "lunch", "dinner", "snacks"] as const;
export type MealType = (typeof MEALS)[number];
export const MEAL_LABEL: Record<MealType, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snacks: "Snacks" };

export type DayType = "training" | "rest";

export interface Nutrients {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
}

export const ZERO_NUTRIENTS: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null, sugarG: null, sodiumMg: null };

/** Daily goals. Fibre and water are optional extras that are tracked but not part of the adherence score. */
export interface Targets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** "g", "mL", "piece" as shown next to a quantity. */
export const unitLabel = (unit: ServingUnit, quantity = 2): string => (unit === "piece" ? (quantity === 1 ? "piece" : "pieces") : unit);

/** "100 g", "1 piece", "250 mL" */
export function servingLabel(size: number, unit: ServingUnit): string {
  const n = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(size);
  return unit === "piece" ? `${n} ${unitLabel(unit, size)}` : `${n} ${unit}`;
}
