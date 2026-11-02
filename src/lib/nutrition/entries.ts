import type { Tables } from "@/lib/db/types";
import { energyCheck, type EnergyCheckResult } from "./energy-check";
import { detectOutlier, type OutlierResult } from "./outliers";
import type { MealType, Nutrients, ServingUnit } from "./types";

/** A diary entry as the UI uses it (camelCase, numbers). */
export interface DiaryEntry {
  id: string;
  date: string;
  meal: MealType;
  name: string;
  brand: string | null;
  provider: Tables<"food_log_entries">["provider"];
  providerFoodId: string | null;
  quantity: number;
  unit: ServingUnit;
  /** Set when the amount was entered in a named portion ("scoop"); `quantity` is still in grams/mL. */
  portionLabel: string | null;
  portionCount: number | null;
  nutrients: Nutrients;
  isQuickAdd: boolean;
  flagged: boolean;
  flagReason: string | null;
  coachEdited: boolean;
  originalValues: Record<string, unknown> | null;
}

const num = (v: number | null) => (v === null ? null : Number(v));

export function rowToEntry(row: Tables<"food_log_entries">): DiaryEntry {
  return {
    id: row.id,
    date: row.log_date,
    meal: row.meal,
    name: row.name,
    brand: row.brand,
    provider: row.provider,
    providerFoodId: row.provider_food_id,
    quantity: Number(row.quantity),
    unit: row.unit,
    portionLabel: row.portion_label,
    portionCount: num(row.portion_count),
    nutrients: {
      kcal: Number(row.kcal),
      proteinG: Number(row.protein_g),
      carbsG: Number(row.carbs_g),
      fatG: Number(row.fat_g),
      fibreG: num(row.fibre_g),
      sugarG: num(row.sugar_g),
      sodiumMg: num(row.sodium_mg),
    },
    isQuickAdd: row.is_quick_add,
    flagged: row.flagged,
    flagReason: row.flag_reason,
    coachEdited: row.coach_edited,
    originalValues: (row.original_values as Record<string, unknown> | null) ?? null,
  };
}

export interface EntryChecks {
  energy: EnergyCheckResult;
  outlier: OutlierResult;
  /** Anything worth the coach's attention: a manual flag, an energy mismatch or an outlier. */
  needsReview: boolean;
}

/** Automatic sanity checks on one entry (the coach's manual flag is separate). */
export function entryChecks(e: Pick<DiaryEntry, "nutrients" | "isQuickAdd" | "flagged">): EntryChecks {
  const energy = energyCheck({ kcal: e.nutrients.kcal, proteinG: e.nutrients.proteinG, carbsG: e.nutrients.carbsG, fatG: e.nutrients.fatG, isQuickAdd: e.isQuickAdd });
  const outlier = detectOutlier(e.nutrients);
  return { energy, outlier, needsReview: e.flagged || energy.status === "mismatch" || outlier.isOutlier };
}
