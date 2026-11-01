"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { archiveExerciseSchema, createExerciseSchema, updateExerciseSchema } from "@/lib/validation/training";

export const createExercise = formAction("createExercise", createExerciseSchema, async (input) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("exercises").insert({
    owner_coach_id: ctx.coach.id,
    name: input.name,
    muscle_group: input.muscle_group,
    equipment: input.equipment,
    instructions: input.instructions ?? null,
    video_url: input.video_url ?? null,
  });
  if (error) {
    if (error.code === "23505") throw new UserError("You already have an exercise with that name.", { name: ["Already exists"] });
    rethrowDb(error);
  }
  revalidatePath("/coach/exercises");
  return { message: "Exercise added." };
});

export const updateExercise = formAction("updateExercise", updateExerciseSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("exercises")
    .update({
      name: input.name,
      muscle_group: input.muscle_group,
      equipment: input.equipment,
      instructions: input.instructions ?? null,
      video_url: input.video_url ?? null,
    })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") throw new UserError("You already have an exercise with that name.", { name: ["Already exists"] });
    rethrowDb(error);
  }
  if (!data) throw new UserError("Only your own custom exercises can be edited.");
  revalidatePath("/coach/exercises");
  return { message: "Saved." };
});

/** Archive instead of delete: exercises may be used in programs and in clients' logged history. */
export const setExerciseArchived = formAction("setExerciseArchived", archiveExerciseSchema, async ({ id, archived }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("exercises")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("Only your own custom exercises can be archived.");
  revalidatePath("/coach/exercises");
  return { message: archived ? "Archived." : "Restored." };
});
