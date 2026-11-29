"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient } from "@/lib/auth/session";
import { exerciseHistoryFor } from "@/lib/data/training";
import { addDays, todayIn } from "@/lib/format/au";
import { log } from "@/lib/logger";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { detectPrs, foldBests, type PrType } from "@/lib/training/pr";
import { isExerciseType, type ExerciseType } from "@/lib/training/exercise-types";
import { discardSessionSchema, exerciseHistorySchema, finishWorkoutSchema, repeatWorkoutSchema, startSessionSchema } from "@/lib/validation/training";

/**
 * Start (or resume) a workout. With a program day it resumes an unfinished session for that day from the
 * last few days instead of creating a duplicate; without one it's an ad-hoc workout.
 */
export const startSession = formAction("startSession", startSessionSchema, async ({ program_day_id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const today = todayIn(ctx.profile.timezone);

  let title = "Workout";
  let programId: string | null = null;
  if (program_day_id) {
    // RLS only lets a client see days of their own assigned program.
    const { data: day } = await supabase.from("program_days").select("id, name, program_id").eq("id", program_day_id).maybeSingle();
    if (!day) throw new UserError("That workout isn't available.");
    title = day.name;
    programId = day.program_id;

    const { data: open } = await supabase
      .from("workout_sessions")
      .select("id")
      .eq("client_id", ctx.client.id)
      .eq("program_day_id", day.id)
      .is("completed_at", null)
      .gte("performed_on", addDays(today, -3))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (open) redirect(`/client/train/session/${open.id}`);
  }

  const { data: created, error } = await supabase
    .from("workout_sessions")
    .insert({ client_id: ctx.client.id, program_id: programId, program_day_id: program_day_id ?? null, title, performed_on: today })
    .select("id")
    .single();
  if (error) rethrowDb(error);
  redirect(`/client/train/session/${created.id}`);
});

export interface FinishedWorkout {
  /** Real PRs only: the first-ever value for an exercise is a baseline and is not celebrated. */
  prs: { exerciseId: string; name: string; type: PrType; value: number; previousValue: number | null }[];
}

/**
 * Finish a workout: PRs are detected here on the server from the PR ledger (never trusted from the
 * browser), then everything is saved in one transaction by the save_workout RPC.
 */
export const finishWorkout = jsonAction("finishWorkout", finishWorkoutSchema, async (input): Promise<FinishedWorkout> => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();

  const { data: session } = await supabase.from("workout_sessions").select("id").eq("id", input.session_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!session) throw new UserError("That workout wasn't found.");

  const exerciseIds = [...new Set(input.sets.map((s) => s.exercise_id))];
  const [exercises, ledger] = await Promise.all([
    supabase.from("exercises").select("id, name, equipment, exercise_type").in("id", exerciseIds),
    supabase.from("personal_records").select("exercise_id, type, value").eq("client_id", ctx.client.id).in("exercise_id", exerciseIds).neq("session_id", input.session_id),
  ]);
  if (exercises.error) throw exercises.error;
  if (ledger.error) throw ledger.error;

  const byId = new Map(exercises.data.map((e) => [e.id, e]));
  if (exerciseIds.some((id) => !byId.has(id))) throw new UserError("One of those exercises isn't available any more.");

  const prior = foldBests(ledger.data.map((r) => ({ exercise_id: r.exercise_id, type: r.type, value: Number(r.value) })));
  const typeOf = (id: string): ExerciseType => {
    const t = byId.get(id)?.exercise_type;
    return isExerciseType(t) ? t : "weight_reps";
  };
  const prs = detectPrs(
    input.sets.map((s) => ({ exerciseId: s.exercise_id, weightKg: s.weight_kg, reps: s.reps, isWarmup: s.is_warmup || s.set_type === "warmup", durationSeconds: s.duration_seconds, distanceM: s.distance_m })),
    prior,
    typeOf,
  );

  const { error } = await supabase.rpc("save_workout", {
    p_session_id: input.session_id,
    p_notes: input.notes,
    p_sets: input.sets,
    p_prs: prs.map((p) => ({ exercise_id: p.exerciseId, type: p.type, value: p.value, previous_value: p.previousValue, is_baseline: p.isBaseline })),
  });
  if (error) rethrowDb(error, "That workout wasn't found.");

  // The name, a line about it and the per-exercise notes. Not worth losing the sets over if this part fails.
  const extras = await supabase.rpc("save_workout_extras", {
    p_session_id: input.session_id,
    p_title: input.title,
    p_description: input.description,
    p_exercise_notes: input.exercise_notes.filter((n) => exerciseIds.includes(n.exercise_id) || n.skipped),
  });
  if (extras.error) log.warn("workout.extras_failed", { code: extras.error.code ?? "unknown" });

  revalidatePath("/client/train");
  revalidatePath(`/coach/clients/${ctx.client.id}`);
  return {
    prs: prs
      .filter((p) => !p.isBaseline)
      .map((p) => ({ exerciseId: p.exerciseId, name: byId.get(p.exerciseId)?.name ?? "Exercise", type: p.type, value: p.value, previousValue: p.previousValue })),
  };
});

/**
 * "Repeat this workout": a new session that starts from the sets of a finished one (the exercises in order, the same number of
 * sets, last time's weights as the starting point). Nothing is copied as done: the person logs it fresh.
 */
export const repeatWorkout = formAction("repeatWorkout", repeatWorkoutSchema, async ({ session_id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: original } = await supabase.from("workout_sessions").select("id, title, program_id, program_day_id").eq("id", session_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!original) throw new UserError("That workout wasn't found.");
  const { data: created, error } = await supabase
    .from("workout_sessions")
    .insert({ client_id: ctx.client.id, program_id: original.program_id, program_day_id: original.program_day_id, title: original.title, performed_on: todayIn(ctx.profile.timezone), repeat_of: original.id })
    .select("id")
    .single();
  if (error) rethrowDb(error);
  redirect(`/client/train/session/${created.id}`);
});

/** Throw away an unfinished workout. Completed workouts are part of the coach's record and can't be discarded here. */
export const discardSession = formAction("discardSession", discardSessionSchema, async ({ session_id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("workout_sessions").delete().eq("id", session_id).eq("client_id", ctx.client.id).is("completed_at", null);
  if (error) rethrowDb(error);
  revalidatePath("/client/train");
  redirect("/client/train");
});

/** Last time and personal bests for one exercise, for a lift added to the workout on the fly or swapped in (planned ones come with the page). */
export const getExerciseHistory = jsonAction("getExerciseHistory", exerciseHistorySchema, async ({ session_id, exercise_id, sets }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  return exerciseHistoryFor(supabase, ctx.client.id, exercise_id, session_id, sets);
});
