"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireUser } from "@/lib/auth/session";
import { toJson } from "@/lib/db/json";
import type { TablesUpdate } from "@/lib/db/types";
import { todayIn } from "@/lib/format/au";
import { findPortion, portionQuantity } from "@/lib/nutrition/portions";
import { createFoodRegistry } from "@/lib/nutrition/providers";
import type { FoodItem, FoodProviderId } from "@/lib/nutrition/providers/types";
import { scaleNutrients } from "@/lib/nutrition/scale";
import { entryInsertFromStored, storedItemFromEntry, storedItemFromFood, storedItemSchema, type StoredItem } from "@/lib/nutrition/stored-item";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { isPlausibleLogDate } from "@/lib/validation/common";
import {
  addEntrySchema,
  addSavedMealSchema,
  barcodeSchema,
  copyDaySchema,
  dayTypeSchema,
  deleteEntrySchema,
  deleteSavedMealSchema,
  favouriteSchema,
  foodRefSchema as foodRefOnlySchema,
  logPlanMealSchema,
  quickEntrySchema,
  saveMealSchema,
  searchFoodsSchema,
  updateEntrySchema,
  waterSchema,
} from "@/lib/validation/nutrition";

function assertLogDate(date: string, tz: string) {
  if (!isPlausibleLogDate(date, todayIn(tz))) throw new UserError("That date isn't available for logging.");
}

/** Serialisable search results: the food plus any provider that was skipped because it isn't set up yet. */
export interface FoodSearchResult {
  items: FoodItem[];
  skipped: FoodProviderId[];
}

/** Search every configured food provider. Works for coaches (builders) and clients (diary). */
export const searchFoods = jsonAction("searchFoods", searchFoodsSchema, async ({ query }): Promise<FoodSearchResult> => {
  await requireUser();
  const registry = createFoodRegistry(await supabaseServer());
  return registry.search(query, { limit: 25 });
});

/** Fetch one food by reference (used to open the amount picker from Recent/Favourites or after creating a food). */
export const getFood = jsonAction("getFood", foodRefOnlySchema, async ({ provider, id }): Promise<FoodItem | null> => {
  await requireUser();
  return createFoodRegistry(await supabaseServer()).getById(provider, id);
});

export interface BarcodeLookup {
  item: FoodItem | null;
  /** True when no real barcode database is configured yet, so "not found" may just mean "not in our own foods". */
  lookupTbc: boolean;
}

export const lookupBarcode = jsonAction("lookupBarcode", barcodeSchema, async ({ code }): Promise<BarcodeLookup> => {
  await requireUser();
  const registry = createFoodRegistry(await supabaseServer());
  const { item } = await registry.getByBarcode(code);
  return { item, lookupTbc: !(await registry.isExternalConfigured()) };
});

/** Log a food. Nutrients are computed here from the provider's data, never taken from the browser. */
export const addFoodEntry = jsonAction("addFoodEntry", addEntrySchema, async ({ date, meal, ref, quantity, portion }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  const food = await createFoodRegistry(supabase).getById(ref.provider, ref.id);
  if (!food) throw new UserError("That food isn't available any more. Try searching for it again.");
  let stored: StoredItem;
  if (portion) {
    // The browser names the portion; what it weighs comes from the food itself.
    const known = findPortion(food.portions, portion.label);
    if (!known) throw new UserError("That measure isn't available for this food any more. Pick an amount again.");
    stored = storedItemFromFood(food, portionQuantity(known, portion.count), { label: known.label, count: portion.count });
  } else {
    stored = storedItemFromFood(food, quantity);
  }
  const { data, error } = await supabase.from("food_log_entries").insert(entryInsertFromStored(stored, { clientId: ctx.client.id, date, meal })).select("id").single();
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
  return { id: data.id };
});

export const addQuickEntry = jsonAction("addQuickEntry", quickEntrySchema, async ({ date, meal, name, kcal, protein_g, carbs_g, fat_g }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  const stored: StoredItem = {
    name: name || "Quick add",
    brand: null,
    provider: null,
    provider_food_id: null,
    food_id: null,
    recipe_id: null,
    quantity: 1,
    unit: "piece",
    kcal,
    protein_g,
    carbs_g,
    fat_g,
    fibre_g: null,
    sugar_g: null,
    sodium_mg: null,
    is_quick_add: true,
  };
  const { error } = await supabase.from("food_log_entries").insert(entryInsertFromStored(stored, { clientId: ctx.client.id, date, meal }));
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
});

/** Change an amount (nutrients rescale from the entry's own snapshot) or, for a quick add, its calories and macros. */
export const updateEntry = jsonAction("updateEntry", updateEntrySchema, async (input) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: row, error } = await supabase.from("food_log_entries").select("*").eq("id", input.id).eq("client_id", ctx.client.id).maybeSingle();
  if (error) rethrowDb(error);
  if (!row) throw new UserError("That entry wasn't found.");

  const patch: TablesUpdate<"food_log_entries"> = {};
  if (input.meal) patch.meal = input.meal;
  if (row.is_quick_add) {
    if (input.kcal !== undefined) patch.kcal = input.kcal;
    if (input.protein_g !== undefined) patch.protein_g = input.protein_g;
    if (input.carbs_g !== undefined) patch.carbs_g = input.carbs_g;
    if (input.fat_g !== undefined) patch.fat_g = input.fat_g;
  } else if (input.quantity !== undefined) {
    const oldNutrients = { kcal: Number(row.kcal), proteinG: Number(row.protein_g), carbsG: Number(row.carbs_g), fatG: Number(row.fat_g), fibreG: row.fibre_g === null ? null : Number(row.fibre_g), sugarG: row.sugar_g === null ? null : Number(row.sugar_g), sodiumMg: row.sodium_mg === null ? null : Number(row.sodium_mg) };
    const n = scaleNutrients({ servingSize: Number(row.quantity), nutrients: oldNutrients }, input.quantity);
    Object.assign(patch, { quantity: input.quantity, kcal: n.kcal, protein_g: n.proteinG, carbs_g: n.carbsG, fat_g: n.fatG, fibre_g: n.fibreG, sugar_g: n.sugarG, sodium_mg: n.sodiumMg });
  }
  if (Object.keys(patch).length === 0) return;
  const { error: updateError } = await supabase.from("food_log_entries").update(patch).eq("id", input.id);
  if (updateError) rethrowDb(updateError);
  revalidatePath("/client", "layout");
});

export const deleteEntry = jsonAction("deleteEntry", deleteEntrySchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("food_log_entries").delete().eq("id", id).eq("client_id", ctx.client.id);
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
});

/** "Copy yesterday": duplicate a day's entries (or one meal) onto another day. Review flags are never copied. */
export const copyDay = jsonAction("copyDay", copyDaySchema, async ({ from, to, meal }) => {
  const ctx = await requireClient();
  assertLogDate(to, ctx.profile.timezone);
  const supabase = await supabaseServer();
  let q = supabase.from("food_log_entries").select("*").eq("client_id", ctx.client.id).eq("log_date", from).order("created_at");
  if (meal) q = q.eq("meal", meal);
  const { data, error } = await q.limit(60);
  if (error) rethrowDb(error);
  if (data.length === 0) throw new UserError(meal ? "There's nothing logged for that meal to copy." : "There's nothing logged on that day to copy.");
  const rows = data.map((r) => entryInsertFromStored(storedItemFromEntry(r), { clientId: ctx.client.id, date: to, meal: r.meal }));
  const { error: insertError } = await supabase.from("food_log_entries").insert(rows);
  if (insertError) rethrowDb(insertError);
  revalidatePath("/client", "layout");
  return { copied: rows.length };
});

export const setWater = jsonAction("setWater", waterSchema, async ({ date, ml }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("daily_logs").upsert({ client_id: ctx.client.id, log_date: date, water_ml: ml }, { onConflict: "client_id,log_date" });
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
});

/** Override whether a day uses training or rest-day targets; "auto" goes back to the program schedule. */
export const setDayType = jsonAction("setDayType", dayTypeSchema, async ({ date, day_type }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("daily_logs").upsert({ client_id: ctx.client.id, log_date: date, day_type_override: day_type === "auto" ? null : day_type }, { onConflict: "client_id,log_date" });
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
});

export const toggleFavourite = jsonAction("toggleFavourite", favouriteSchema, async ({ ref, favourite }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  if (!favourite) {
    const { error } = await supabase.from("favourite_foods").delete().eq("client_id", ctx.client.id).eq("provider", ref.provider).eq("provider_food_id", ref.id);
    if (error) rethrowDb(error);
  } else {
    const food = await createFoodRegistry(supabase).getById(ref.provider, ref.id);
    if (!food) throw new UserError("That food isn't available any more.");
    const { error } = await supabase.from("favourite_foods").upsert(
      { client_id: ctx.client.id, provider: food.provider as "custom" | "placeholder", provider_food_id: food.providerFoodId, food_id: food.provider === "custom" ? food.providerFoodId : null, name: food.name, brand: food.brand, quantity: food.servingSize, unit: food.servingUnit },
      { onConflict: "client_id,provider,provider_food_id" },
    );
    if (error) rethrowDb(error);
  }
  revalidatePath("/client", "layout");
});

/** Save what's in one meal on one day as a reusable meal. */
export const saveMeal = jsonAction("saveMeal", saveMealSchema, async ({ date, meal, name }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("food_log_entries").select("*").eq("client_id", ctx.client.id).eq("log_date", date).eq("meal", meal).order("created_at").limit(60);
  if (error) rethrowDb(error);
  if (data.length === 0) throw new UserError("Add some food to this meal before saving it.");
  const { error: insertError } = await supabase.from("saved_meals").insert({ client_id: ctx.client.id, name, items: toJson(data.map(storedItemFromEntry)) });
  if (insertError) rethrowDb(insertError);
  revalidatePath("/client", "layout");
});

function parseStored(json: unknown): StoredItem[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const r = storedItemSchema.safeParse(x);
    return r.success ? [r.data as StoredItem] : [];
  });
}

export const addSavedMeal = jsonAction("addSavedMeal", addSavedMealSchema, async ({ id, date, meal }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("saved_meals").select("items").eq("id", id).eq("client_id", ctx.client.id).maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That saved meal wasn't found.");
  const items = parseStored(data.items);
  if (items.length === 0) throw new UserError("That saved meal is empty.");
  const { error: insertError } = await supabase.from("food_log_entries").insert(items.map((i) => entryInsertFromStored(i, { clientId: ctx.client.id, date, meal })));
  if (insertError) rethrowDb(insertError);
  revalidatePath("/client", "layout");
  return { added: items.length };
});

export const deleteSavedMeal = jsonAction("deleteSavedMeal", deleteSavedMealSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("saved_meals").delete().eq("id", id).eq("client_id", ctx.client.id);
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
});

/** Log one meal of the coach's plan into the diary in a single tap. */
export const logPlanMeal = jsonAction("logPlanMeal", logPlanMealSchema, async ({ plan_id, day_id, meal_id, date, meal }) => {
  const ctx = await requireClient();
  assertLogDate(date, ctx.profile.timezone);
  const supabase = await supabaseServer();
  // RLS means a client can only read their own assigned plan.
  const { data, error } = await supabase.from("meal_plan_days").select("meals").eq("id", day_id).eq("plan_id", plan_id).maybeSingle();
  if (error) rethrowDb(error);
  const planMeal = (Array.isArray(data?.meals) ? (data.meals as { id?: string; items?: unknown }[]) : []).find((m) => m.id === meal_id);
  if (!planMeal) throw new UserError("That meal isn't in your plan any more.");
  const items = parseStored(planMeal.items);
  if (items.length === 0) throw new UserError("That meal has no foods in it yet.");
  const { error: insertError } = await supabase.from("food_log_entries").insert(items.map((i) => entryInsertFromStored(i, { clientId: ctx.client.id, date, meal })));
  if (insertError) rethrowDb(insertError);
  revalidatePath("/client", "layout");
  return { added: items.length };
});
