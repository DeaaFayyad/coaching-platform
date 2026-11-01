"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { toJson } from "@/lib/db/json";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { assignPlanSchema, createPlanSchema, createRecipeSchema, deletePlanSchema, deleteRecipeSchema, mealPlanSchema, recipeSchema } from "@/lib/validation/nutrition";

// --- recipes ----------------------------------------------------------------------------------------------
export const createRecipe = formAction("createRecipe", createRecipeSchema, async ({ name }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("recipes").insert({ coach_id: ctx.coach.id, name }).select("id").single();
  if (error) rethrowDb(error);
  revalidatePath("/coach/nutrition/recipes");
  redirect(`/coach/nutrition/recipes/${data.id}`);
});

export const saveRecipe = jsonAction("saveRecipe", recipeSchema, async (recipe) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("recipes")
    .update({ name: recipe.name, servings: recipe.servings, notes: recipe.notes, items: toJson(recipe.items) })
    .eq("id", recipe.id)
    .select("id")
    .maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That recipe wasn't found.");
  revalidatePath("/coach/nutrition/recipes");
  return { savedAt: new Date().toISOString() };
});

export const deleteRecipe = formAction("deleteRecipe", deleteRecipeSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("recipes").delete().eq("id", id);
  if (error) rethrowDb(error);
  revalidatePath("/coach/nutrition/recipes");
  redirect("/coach/nutrition/recipes");
});

// --- meal plans -------------------------------------------------------------------------------------------
const MEAL_NAMES = ["Breakfast", "Lunch", "Dinner", "Snacks"];

/** A new template with a training day and a rest day, each with the four usual meals. */
export const createPlan = formAction("createPlan", createPlanSchema, async ({ name }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data: plan, error } = await supabase.from("meal_plans").insert({ coach_id: ctx.coach.id, is_template: true, name }).select("id").single();
  if (error) rethrowDb(error);
  const meals = () => MEAL_NAMES.map((n) => ({ id: crypto.randomUUID(), name: n, items: [] }));
  const { error: dayError } = await supabase.from("meal_plan_days").insert([
    { plan_id: plan.id, position: 0, name: "Training day", day_type: "training", meals: meals() },
    { plan_id: plan.id, position: 1, name: "Rest day", day_type: "rest", meals: meals() },
  ]);
  if (dayError) rethrowDb(dayError);
  revalidatePath("/coach/nutrition/plans");
  redirect(`/coach/nutrition/plans/${plan.id}`);
});

export const savePlan = jsonAction("savePlan", mealPlanSchema, async (plan) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_meal_plan", { p: toJson(plan) });
  if (error) rethrowDb(error, "That meal plan wasn't found, or you don't have access to it.");
  revalidatePath("/coach/nutrition/plans");
  return { savedAt: new Date().toISOString() };
});

export const duplicatePlan = formAction("duplicatePlan", deletePlanSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data: source } = await supabase.from("meal_plans").select("name").eq("id", id).maybeSingle();
  if (!source) throw new UserError("That meal plan wasn't found.");
  const { data: newId, error } = await supabase.rpc("clone_meal_plan", { p_source: id, p_name: `${source.name} (copy)` });
  if (error) rethrowDb(error, "That meal plan wasn't found.");
  revalidatePath("/coach/nutrition/plans");
  redirect(`/coach/nutrition/plans/${newId}`);
});

/** Assign a template to a client as their own copy (their previous active plan is completed). */
export const assignPlan = formAction("assignPlan", assignPlanSchema, async ({ plan_id, client_id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data: plan } = await supabase.from("meal_plans").select("name, is_template").eq("id", plan_id).maybeSingle();
  if (!plan?.is_template) throw new UserError("Choose a template to assign.");
  const { error } = await supabase.rpc("clone_meal_plan", { p_source: plan_id, p_name: plan.name, p_target_client: client_id });
  if (error) rethrowDb(error, "That client or plan wasn't found.");
  revalidatePath("/coach/nutrition/plans");
  revalidatePath(`/coach/clients/${client_id}`);
  return { message: "Meal plan assigned. It shows on their Food tab." };
});

export const deletePlan = formAction("deletePlan", deletePlanSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("meal_plans").delete().eq("id", id).eq("is_template", true).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("Only templates can be deleted.");
  revalidatePath("/coach/nutrition/plans");
  redirect("/coach/nutrition/plans");
});
