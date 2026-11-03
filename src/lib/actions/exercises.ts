"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach, requireUser } from "@/lib/auth/session";
import { loadExerciseDetail } from "@/lib/data/exercise-detail";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { archiveExerciseSchema, coachNoteSchema, createExerciseSchema, exerciseDetailSchema, favouriteExerciseSchema, requestExerciseSchema, updateExerciseSchema } from "@/lib/validation/training";

export const createExercise = formAction("createExercise", createExerciseSchema, async (input) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("exercises").insert({
    owner_coach_id: ctx.coach.id,
    name: input.name,
    muscle_group: input.muscle_group,
    equipment: input.equipment,
    exercise_type: input.exercise_type,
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
      exercise_type: input.exercise_type,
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

// --- the library: picking, favourites, requests, a coach's own notes ---------------------------------------

/**
 * Add a custom exercise from the picker, in one go, and hand it back so it can be used straight away. A coach's own: a client
 * cannot make one (row-level security refuses). The type is required: it decides which boxes a set shows.
 */
export const createExerciseInline = jsonAction("createExerciseInline", createExerciseSchema, async (input) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("exercises")
    .insert({ owner_coach_id: ctx.coach.id, name: input.name, muscle_group: input.muscle_group, equipment: input.equipment, exercise_type: input.exercise_type, instructions: input.instructions ?? null, video_url: input.video_url ?? null })
    .select("id, name, muscle_group, equipment, exercise_type, aliases, source, owner_coach_id, instructions, video_url")
    .single();
  if (error) {
    if (error.code === "23505") throw new UserError("You already have an exercise with that name.", { name: ["Already exists"] });
    rethrowDb(error);
  }
  revalidatePath("/coach/exercises");
  return { id: data.id, name: data.name, muscle_group: data.muscle_group, equipment: data.equipment, exercise_type: data.exercise_type, aliases: data.aliases, source: data.source, owner_coach_id: data.owner_coach_id, instructions: data.instructions, video_url: data.video_url, archived: false, primary_muscles: [] as string[], category: null };
});

/** Star or un-star an exercise for the signed-in person (client or coach). */
export const setExerciseFavourite = jsonAction("setExerciseFavourite", favouriteExerciseSchema, async ({ exercise_id, on }) => {
  const user = await requireUser();
  const supabase = await supabaseServer();
  const { error } = on
    ? await supabase.from("exercise_favourites").upsert({ profile_id: user.id, exercise_id }, { onConflict: "profile_id,exercise_id", ignoreDuplicates: true })
    : await supabase.from("exercise_favourites").delete().eq("profile_id", user.id).eq("exercise_id", exercise_id);
  if (error) rethrowDb(error, "That exercise isn't available.");
  return { on };
});

/** "Please add this exercise": a note that lands on a to-do list for whoever runs the platform (the exercise_requests table). */
export const requestExercise = jsonAction("requestExercise", requestExerciseSchema, async ({ name, note }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("exercise_requests").insert({ coach_id: ctx.coach.id, name, note: note ?? "" });
  if (error) rethrowDb(error);
  return { message: "Thanks. Your request has been noted, and we'll add it to the library." };
});

/** A coach's own cues and demo-video link for any exercise, shown to their clients wherever the exercise appears. */
export const saveExerciseCoachNote = jsonAction("saveExerciseCoachNote", coachNoteSchema, async ({ exercise_id, cues, video_url }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  if (!cues && !video_url) {
    const { error } = await supabase.from("exercise_coach_notes").delete().eq("coach_id", ctx.coach.id).eq("exercise_id", exercise_id);
    if (error) rethrowDb(error);
    return { message: "Removed." };
  }
  const { error } = await supabase.from("exercise_coach_notes").upsert({ coach_id: ctx.coach.id, exercise_id, cues: cues ?? "", video_url: video_url ?? null }, { onConflict: "coach_id,exercise_id" });
  if (error) rethrowDb(error, "That exercise isn't available.");
  revalidatePath("/client", "layout");
  return { message: "Saved. Your clients will see this." };
});

/** The exercise sheet's content: for a client their own history, for a coach the history of the client they are looking at. */
export const getExerciseDetail = jsonAction("getExerciseDetail", exerciseDetailSchema, async ({ exercise_id, client_id }) => {
  const user = await requireUser();
  const supabase = await supabaseServer();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  const isCoach = profile?.role === "coach";
  let clientId: string | null = null;
  if (isCoach) {
    // A coach names the client; the database only returns history for their own clients.
    clientId = client_id ?? null;
  } else {
    const { data: c } = await supabase.from("clients").select("id").eq("profile_id", user.id).maybeSingle();
    clientId = c?.id ?? null;
  }
  const detail = await loadExerciseDetail(supabase, { exerciseId: exercise_id, profileId: user.id, clientId, isCoach });
  if (!detail) throw new UserError("That exercise isn't available.");
  return detail;
});
