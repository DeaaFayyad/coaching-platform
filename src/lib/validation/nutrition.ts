import { z } from "zod";
import { MEALS } from "@/lib/nutrition/types";
import { MAX_PORTIONS, portionRowProblems } from "@/lib/nutrition/portions";
import { storedItemSchema } from "@/lib/nutrition/stored-item";
import { SERVING_UNITS } from "@/lib/nutrition/types";
import { emptyToUndefined, optionalNumber, optionalText, optionalYmd, requiredText, uuidField, ymdField } from "./common";

const meal = z.enum(MEALS);
const dayType = z.enum(["training", "rest"]);
const nutrient = (max: number) => z.number().min(0).max(max);

// --- the diary (called from client components with plain objects) ---------------------------------------
export const foodRefSchema = z.object({
  provider: z.enum(["custom", "placeholder"]),
  id: z.string().trim().min(1).max(80),
});

export const searchFoodsSchema = z.object({ query: z.string().trim().min(1, "Type something to search").max(60) });
export const barcodeSchema = z.object({ code: z.string().trim().regex(/^[0-9]{6,14}$/, "Barcodes are 6 to 14 digits") });

export const addEntrySchema = z.object({
  date: ymdField,
  meal,
  ref: foodRefSchema,
  quantity: z.number().gt(0, "Enter an amount").max(100000),
  /** The amount was entered as a count of a named portion. The server looks the portion up on the food and works out the quantity itself. */
  portion: z.object({ label: z.string().trim().min(1).max(40), count: z.number().gt(0).max(1000) }).optional(),
});

export const quickEntrySchema = z.object({
  date: ymdField,
  meal,
  name: z.string().trim().max(120).default(""),
  kcal: nutrient(20000),
  protein_g: nutrient(2000).default(0),
  carbs_g: nutrient(2000).default(0),
  fat_g: nutrient(2000).default(0),
});

export const updateEntrySchema = z.object({
  id: uuidField,
  meal: meal.optional(),
  quantity: z.number().gt(0).max(100000).optional(),
  kcal: nutrient(20000).optional(),
  protein_g: nutrient(2000).optional(),
  carbs_g: nutrient(2000).optional(),
  fat_g: nutrient(2000).optional(),
});

export const deleteEntrySchema = z.object({ id: uuidField });
export const copyDaySchema = z.object({ from: ymdField, to: ymdField, meal: meal.optional() });
export const waterSchema = z.object({ date: ymdField, ml: z.number().int().min(0).max(20000) });
export const dayTypeSchema = z.object({ date: ymdField, day_type: z.enum(["training", "rest", "auto"]) });
export const favouriteSchema = z.object({ ref: foodRefSchema, favourite: z.boolean() });
export const saveMealSchema = z.object({ date: ymdField, meal, name: requiredText(60, "Name") });
export const addSavedMealSchema = z.object({ id: uuidField, date: ymdField, meal });
export const deleteSavedMealSchema = z.object({ id: uuidField });
export const logPlanMealSchema = z.object({ plan_id: uuidField, day_id: uuidField, meal_id: uuidField, date: ymdField, meal });

// --- foods (forms) --------------------------------------------------------------------------------------
const toList = (v: unknown) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

export const foodFormSchema = z
  .object({
  name: requiredText(120, "Name"),
  brand: optionalText(80),
  barcode: z.preprocess(emptyToUndefined, z.string().trim().regex(/^[0-9]{6,14}$/, "Digits only, 6 to 14 long").optional()),
  serving_size: z.coerce.number().gt(0, "Enter a serving size").max(10000),
  serving_unit: z.enum(SERVING_UNITS),
  kcal: z.coerce.number().min(0).max(20000),
  protein_g: z.coerce.number().min(0).max(2000),
  carbs_g: z.coerce.number().min(0).max(2000),
  fat_g: z.coerce.number().min(0).max(2000),
  fibre_g: optionalNumber(0, 2000),
  sugar_g: optionalNumber(0, 2000),
  sodium_mg: optionalNumber(0, 200000),
  // Named portions arrive as two parallel lists of inputs, one pair per row.
  portion_label: z.preprocess(toList, z.array(z.string().max(40)).max(MAX_PORTIONS)),
  portion_amount: z.preprocess(toList, z.array(z.string().max(12)).max(MAX_PORTIONS)),
  })
  .superRefine((v, ctx) => {
    for (const [field, message] of portionRowProblems(v.portion_label, v.portion_amount, v.serving_unit)) ctx.addIssue({ code: "custom", path: [field], message });
  });
export const updateFoodSchema = foodFormSchema.extend({ id: uuidField });
export const verifyFoodSchema = z.object({ id: uuidField, verified: z.preprocess((v) => v === "true" || v === true, z.boolean()) });
export const deleteFoodSchema = z.object({ id: uuidField });

// --- recipes and meal plans (JSON from the builders) ------------------------------------------------------
const builderItem = storedItemSchema.extend({ id: uuidField });

export const recipeSchema = z.object({
  id: uuidField,
  name: requiredText(80, "Recipe name"),
  servings: z.number().gt(0, "Servings must be more than 0").max(100),
  notes: z.string().trim().max(2000),
  items: z.array(builderItem).max(60, "60 ingredients at most"),
});

export const mealPlanSchema = z
  .object({
    id: uuidField,
    name: requiredText(80, "Plan name"),
    notes: z.string().trim().max(2000),
    days: z
      .array(
        z.object({
          id: uuidField,
          name: requiredText(60, "Day name"),
          day_type: dayType.nullable(),
          meals: z.array(z.object({ id: uuidField, name: requiredText(40, "Meal name"), items: z.array(builderItem).max(40) })).max(12),
        }),
      )
      .max(14, "14 days at most"),
  })
  .superRefine((plan, ctx) => {
    const seen = new Set<string>();
    for (const d of plan.days) {
      if (seen.has(d.id)) ctx.addIssue({ code: "custom", message: "Duplicate day id" });
      seen.add(d.id);
    }
  });

export const createRecipeSchema = z.object({ name: requiredText(80, "Recipe name") });
export const createPlanSchema = z.object({ name: requiredText(80, "Plan name") });
export const deleteRecipeSchema = z.object({ id: uuidField });
export const deletePlanSchema = z.object({ id: uuidField });
export const assignPlanSchema = z.object({ plan_id: uuidField, client_id: uuidField });

// --- targets and review (coach) ---------------------------------------------------------------------------
const requiredNumber = (min: number, max: number, label: string) =>
  z.coerce.number({ error: `${label} is required` }).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`);

export const targetsFormSchema = z.object({
  client_id: uuidField,
  effective_from: ymdField,
  training_kcal: requiredNumber(500, 20000, "Training calories"),
  training_protein_g: requiredNumber(0, 1000, "Training protein"),
  training_carbs_g: requiredNumber(0, 2000, "Training carbs"),
  training_fat_g: requiredNumber(0, 1000, "Training fat"),
  rest_kcal: requiredNumber(500, 20000, "Rest-day calories"),
  rest_protein_g: requiredNumber(0, 1000, "Rest-day protein"),
  rest_carbs_g: requiredNumber(0, 2000, "Rest-day carbs"),
  rest_fat_g: requiredNumber(0, 1000, "Rest-day fat"),
  fibre_g: optionalNumber(0, 300),
  water_ml: optionalNumber(0, 20000),
});

export const flagEntrySchema = z.object({
  id: uuidField,
  flagged: z.preprocess((v) => v === "true" || v === true, z.boolean()),
  reason: optionalText(300),
});

export const coachEditEntrySchema = z.object({
  id: uuidField,
  name: requiredText(120, "Name"),
  quantity: z.coerce.number().gt(0).max(100000),
  kcal: z.coerce.number().min(0).max(20000),
  protein_g: z.coerce.number().min(0).max(2000),
  carbs_g: z.coerce.number().min(0).max(2000),
  fat_g: z.coerce.number().min(0).max(2000),
});

export const weekSchema = z.object({ week: optionalYmd });

// --- progress -------------------------------------------------------------------------------------------
export const logMetricsSchema = z
  .object({
    measured_on: ymdField,
    weight_kg: optionalNumber(20, 400),
    body_fat_pct: optionalNumber(2, 70),
    waist_cm: optionalNumber(30, 300),
    hips_cm: optionalNumber(30, 300),
    chest_cm: optionalNumber(30, 300),
    arm_cm: optionalNumber(10, 100),
    thigh_cm: optionalNumber(20, 150),
    notes: optionalText(500),
  })
  .refine((v) => [v.weight_kg, v.body_fat_pct, v.waist_cm, v.hips_cm, v.chest_cm, v.arm_cm, v.thigh_cm].some((x) => x !== undefined), {
    message: "Enter at least one measurement",
    path: ["weight_kg"],
  });

export const deleteMetricSchema = z.object({ id: uuidField });

export const registerPhotoSchema = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i, "Unexpected file path"),
  pose: z.enum(["front", "side", "back", "other"]),
  taken_on: ymdField,
});
export const deletePhotoSchema = z.object({ id: uuidField });

// --- habits ---------------------------------------------------------------------------------------------
export const createHabitSchema = z.object({
  client_id: z.preprocess(emptyToUndefined, uuidField.optional()),
  kind: z.enum(["steps", "sleep_hours", "custom_check", "custom_count"]),
  name: requiredText(60, "Name"),
  target: optionalNumber(0.01, 1000000),
  unit: optionalText(20),
});

export const updateHabitSchema = z.object({
  id: uuidField,
  name: requiredText(60, "Name"),
  target: optionalNumber(0.01, 1000000),
  active: z.preprocess((v) => v === "true" || v === "on" || v === true, z.boolean()),
});

export const logHabitSchema = z.object({ habit_id: uuidField, date: ymdField, value: z.number().min(0).max(1000000) });
