import { z } from "zod";
import type { Tables, TablesInsert } from "@/lib/db/types";
import type { FoodItem } from "./providers/types";
import { scaleNutrients } from "./scale";
import { sumNutrients } from "./totals";
import { SERVING_UNITS, type MealType, type Nutrients } from "./types";

/**
 * One food with a SNAPSHOT of its nutrients for the quantity used (DECISIONS.md D-014). The same shape is
 * stored in diary rows, recipes, saved meals and meal plans, so a change to a food (or to the food database)
 * never rewrites anything already logged or planned. snake_case to match the database columns and JSON.
 */
export interface StoredItem {
  name: string;
  brand: string | null;
  provider: "custom" | "placeholder" | "external" | null;
  provider_food_id: string | null;
  food_id: string | null;
  /** Set on meal-plan items that are a recipe; `quantity` is then a number of servings. */
  recipe_id: string | null;
  quantity: number;
  unit: (typeof SERVING_UNITS)[number];
  /** When the amount was entered in a named portion: which one and how many. `quantity` stays in grams/mL. */
  portion_label?: string | null;
  portion_count?: number | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  is_quick_add: boolean;
}

const optionalNutrient = z.number().min(0).max(200000).nullable();

/** Validates stored items read back from jsonb (never trust the database blindly) or sent from the browser. */
export const storedItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).nullable(),
  provider: z.enum(["custom", "placeholder", "external"]).nullable(),
  provider_food_id: z.string().max(80).nullable(),
  food_id: z.uuid().nullable(),
  recipe_id: z.uuid().nullable().default(null),
  quantity: z.number().gt(0).max(100000),
  unit: z.enum(SERVING_UNITS),
  portion_label: z.string().trim().min(1).max(40).nullable().default(null),
  portion_count: z.number().gt(0).max(1000).nullable().default(null),
  kcal: z.number().min(0).max(20000),
  protein_g: z.number().min(0).max(2000),
  carbs_g: z.number().min(0).max(2000),
  fat_g: z.number().min(0).max(2000),
  fibre_g: optionalNutrient,
  sugar_g: optionalNutrient,
  sodium_mg: optionalNutrient,
  is_quick_add: z.boolean().default(false),
}).refine((i) => (i.portion_label === null) === (i.portion_count === null), { message: "A portion needs both a name and a count", path: ["portion_label"] });

export function storedItemFromFood(food: FoodItem, quantity: number, portion?: { label: string; count: number }): StoredItem {
  const n = scaleNutrients({ servingSize: food.servingSize, nutrients: food.nutrients }, quantity);
  return {
    name: food.name,
    brand: food.brand,
    provider: food.provider,
    provider_food_id: food.providerFoodId,
    food_id: food.provider === "custom" ? food.providerFoodId : null,
    recipe_id: null,
    quantity,
    unit: food.servingUnit,
    portion_label: portion?.label ?? null,
    portion_count: portion?.count ?? null,
    kcal: n.kcal,
    protein_g: n.proteinG,
    carbs_g: n.carbsG,
    fat_g: n.fatG,
    fibre_g: n.fibreG,
    sugar_g: n.sugarG,
    sodium_mg: n.sodiumMg,
    is_quick_add: false,
  };
}

export function storedItemNutrients(i: Pick<StoredItem, "kcal" | "protein_g" | "carbs_g" | "fat_g" | "fibre_g" | "sugar_g" | "sodium_mg">): Nutrients {
  return { kcal: Number(i.kcal), proteinG: Number(i.protein_g), carbsG: Number(i.carbs_g), fatG: Number(i.fat_g), fibreG: i.fibre_g === null ? null : Number(i.fibre_g), sugarG: i.sugar_g === null ? null : Number(i.sugar_g), sodiumMg: i.sodium_mg === null ? null : Number(i.sodium_mg) };
}

/** Per-recipe totals and per-serving values, from the ingredient snapshots. */
export function recipeTotals(items: StoredItem[], servings: number): { total: Nutrients; perServing: Nutrients } {
  const total = sumNutrients(items.map(storedItemNutrients));
  const f = servings > 0 ? 1 / servings : 1;
  const scale = (v: number | null) => (v === null ? null : Math.round(v * f * 10) / 10);
  return {
    total,
    perServing: { kcal: scale(total.kcal)!, proteinG: scale(total.proteinG)!, carbsG: scale(total.carbsG)!, fatG: scale(total.fatG)!, fibreG: scale(total.fibreG), sugarG: scale(total.sugarG), sodiumMg: scale(total.sodiumMg) },
  };
}

export function entryInsertFromStored(item: StoredItem, ctx: { clientId: string; date: string; meal: MealType }): TablesInsert<"food_log_entries"> {
  return {
    client_id: ctx.clientId,
    log_date: ctx.date,
    meal: ctx.meal,
    food_id: item.food_id,
    provider: item.provider,
    provider_food_id: item.provider_food_id,
    name: item.name,
    brand: item.brand,
    quantity: item.quantity,
    unit: item.unit,
    portion_label: item.portion_label ?? null,
    portion_count: item.portion_count ?? null,
    kcal: item.kcal,
    protein_g: item.protein_g,
    carbs_g: item.carbs_g,
    fat_g: item.fat_g,
    fibre_g: item.fibre_g,
    sugar_g: item.sugar_g,
    sodium_mg: item.sodium_mg,
    is_quick_add: item.is_quick_add,
  };
}

export function storedItemFromEntry(row: Tables<"food_log_entries">): StoredItem {
  const n = (v: number | null) => (v === null ? null : Number(v));
  return {
    name: row.name,
    brand: row.brand,
    provider: row.provider as StoredItem["provider"], // constrained by a CHECK in the database
    provider_food_id: row.provider_food_id,
    food_id: row.food_id,
    recipe_id: null,
    quantity: Number(row.quantity),
    unit: row.unit,
    portion_label: row.portion_label,
    portion_count: n(row.portion_count),
    kcal: Number(row.kcal),
    protein_g: Number(row.protein_g),
    carbs_g: Number(row.carbs_g),
    fat_g: Number(row.fat_g),
    fibre_g: n(row.fibre_g),
    sugar_g: n(row.sugar_g),
    sodium_mg: n(row.sodium_mg),
    is_quick_add: row.is_quick_add,
  };
}

const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;
const scaleNullable = (v: number | null, f: number) => (v === null ? null : round1(v * f));

/** Same food, different amount: every nutrient scales from the item's own snapshot (no database needed). */
export function rescaleStored<T extends StoredItem>(item: T, quantity: number): T {
  if (!(quantity > 0) || !(item.quantity > 0)) throw new RangeError("quantity must be positive");
  const f = quantity / item.quantity;
  return {
    ...item,
    quantity,
    // A new amount is no longer "2 scoops" unless the caller says how it is measured.
    portion_label: null,
    portion_count: null,
    kcal: round1(item.kcal * f),
    protein_g: round1(item.protein_g * f),
    carbs_g: round1(item.carbs_g * f),
    fat_g: round1(item.fat_g * f),
    fibre_g: scaleNullable(item.fibre_g, f),
    sugar_g: scaleNullable(item.sugar_g, f),
    sodium_mg: scaleNullable(item.sodium_mg, f),
  };
}

/** A recipe used as a meal-plan item: `servings` portions, nutrients snapshotted from the per-serving values. */
export function recipeItem(recipe: { id: string; name: string; servings: number; items: StoredItem[] }, servings: number): StoredItem {
  const { perServing } = recipeTotals(recipe.items, recipe.servings);
  const n = (v: number | null) => scaleNullable(v, servings);
  return {
    name: recipe.name,
    brand: null,
    provider: null,
    provider_food_id: null,
    food_id: null,
    recipe_id: recipe.id,
    quantity: servings,
    unit: "piece",
    kcal: round1(perServing.kcal * servings),
    protein_g: round1(perServing.proteinG * servings),
    carbs_g: round1(perServing.carbsG * servings),
    fat_g: round1(perServing.fatG * servings),
    fibre_g: n(perServing.fibreG),
    sugar_g: n(perServing.sugarG),
    sodium_mg: n(perServing.sodiumMg),
    is_quick_add: false,
  };
}
