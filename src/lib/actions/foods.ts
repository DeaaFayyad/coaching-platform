"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireCoach, requireUser } from "@/lib/auth/session";
import { toJson } from "@/lib/db/json";
import { portionsFromRows } from "@/lib/nutrition/portions";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { deleteFoodSchema, foodFormSchema, updateFoodSchema, verifyFoodSchema } from "@/lib/validation/nutrition";

const nutrientColumns = (f: ReturnType<typeof foodFormSchema.parse>) => ({
  name: f.name,
  brand: f.brand ?? null,
  barcode: f.barcode ?? null,
  serving_size: f.serving_size,
  serving_unit: f.serving_unit,
  kcal: f.kcal,
  protein_g: f.protein_g,
  carbs_g: f.carbs_g,
  fat_g: f.fat_g,
  fibre_g: f.fibre_g ?? null,
  sugar_g: f.sugar_g ?? null,
  sodium_mg: f.sodium_mg ?? null,
  portions: toJson(portionsFromRows(f.portion_label, f.portion_amount)),
});

/**
 * Create a custom food. A coach's foods are visible to all their clients; a client's go to their coach's
 * network as UNVERIFIED (only their coach can verify them, and the database enforces that).
 */
export const createFood = formAction<typeof foodFormSchema, { foodId: string }>("createFood", foodFormSchema, async (input) => {
  const user = await requireUser();
  if (!user.profile) throw new UserError("Finish setting up your account first.");
  const supabase = await supabaseServer();
  const ownerCoachId = user.profile.role === "coach" ? user.id : (await requireClient()).client.coach_id;
  const { data, error } = await supabase
    .from("foods")
    .insert({ owner_coach_id: ownerCoachId, created_by: user.id, ...nutrientColumns(input) })
    .select("id")
    .single();
  if (error) rethrowDb(error);
  revalidatePath("/coach/nutrition/foods");
  return { message: "Food added.", data: { foodId: data.id } };
});

export const updateFood = formAction("updateFood", updateFoodSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("foods").update(nutrientColumns(input)).eq("id", input.id).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That food wasn't found.");
  revalidatePath("/coach/nutrition/foods");
  return { message: "Saved." };
});

/** Verify (or un-verify) a food. Verified foods are shared with all of the coach's clients. */
export const setFoodVerified = formAction("setFoodVerified", verifyFoodSchema, async ({ id, verified }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("foods").update({ verified }).eq("id", id).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That food wasn't found.");
  revalidatePath("/coach/nutrition/foods");
  return { message: verified ? "Marked as verified." : "Verification removed." };
});

export const deleteFood = formAction("deleteFood", deleteFoodSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("foods").delete().eq("id", id).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That food wasn't found.");
  revalidatePath("/coach/nutrition/foods");
  return { message: "Food deleted. Past diary entries keep their numbers." };
});
