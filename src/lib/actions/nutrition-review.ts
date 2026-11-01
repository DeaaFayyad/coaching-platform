"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { coachEditEntrySchema, flagEntrySchema, targetsFormSchema } from "@/lib/validation/nutrition";

/**
 * Set training-day and rest-day targets. A new row per effective date keeps history, so changing targets
 * today never rewrites how past weeks are scored.
 */
export const setTargets = formAction("setTargets", targetsFormSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const common = { client_id: input.client_id, effective_from: input.effective_from, fibre_g: input.fibre_g ?? null, water_ml: input.water_ml ?? null };
  const { error } = await supabase.from("nutrition_targets").upsert(
    [
      { ...common, day_type: "training" as const, kcal: input.training_kcal, protein_g: input.training_protein_g, carbs_g: input.training_carbs_g, fat_g: input.training_fat_g },
      { ...common, day_type: "rest" as const, kcal: input.rest_kcal, protein_g: input.rest_protein_g, carbs_g: input.rest_carbs_g, fat_g: input.rest_fat_g },
    ],
    { onConflict: "client_id,day_type,effective_from" },
  );
  if (error) rethrowDb(error, "That client wasn't found.");
  revalidatePath(`/coach/clients/${input.client_id}`);
  revalidatePath("/client", "layout");
  return { message: "Targets saved. They apply from that date." };
});

export const flagEntry = formAction("flagEntry", flagEntrySchema, async ({ id, flagged, reason }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("food_log_entries")
    .update({ flagged, flag_reason: flagged ? (reason ?? null) : null })
    .eq("id", id)
    .select("id, client_id")
    .maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That entry wasn't found.");
  revalidatePath(`/coach/clients/${data.client_id}`);
  revalidatePath("/client", "layout");
  return { message: flagged ? "Flagged for your client." : "Flag removed." };
});

/** Correct a diary entry. The database keeps the client's original numbers and marks it as coach-edited. */
export const coachEditEntry = formAction("coachEditEntry", coachEditEntrySchema, async ({ id, name, quantity, kcal, protein_g, carbs_g, fat_g }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("food_log_entries")
    .update({ name, quantity, kcal, protein_g, carbs_g, fat_g })
    .eq("id", id)
    .select("id, client_id")
    .maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That entry wasn't found.");
  revalidatePath(`/coach/clients/${data.client_id}`);
  revalidatePath("/client", "layout");
  return { message: "Corrected. Your client's original numbers are kept." };
});
