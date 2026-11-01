"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import {
  assignProgramSchema,
  createProgramSchema,
  deleteProgramSchema,
  duplicateProgramSchema,
  endProgramSchema,
  programTreeSchema,
} from "@/lib/validation/training";

/** New template with one empty week and one empty day, then straight into the builder. */
export const createProgram = formAction("createProgram", createProgramSchema, async ({ name, description }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data: program, error } = await supabase
    .from("programs")
    .insert({ coach_id: ctx.coach.id, is_template: true, name, description: description ?? "" })
    .select("id")
    .single();
  if (error) rethrowDb(error);

  const { data: week, error: weekError } = await supabase.from("program_weeks").insert({ program_id: program.id, position: 0 }).select("id").single();
  if (weekError) rethrowDb(weekError);
  const { error: dayError } = await supabase.from("program_days").insert({ program_id: program.id, week_id: week.id, position: 0, name: "Day 1" });
  if (dayError) rethrowDb(dayError);

  revalidatePath("/coach/programs");
  redirect(`/coach/programs/${program.id}`);
});

/** Save the whole builder tree atomically (one RPC = one transaction). */
export const saveProgram = jsonAction("saveProgram", programTreeSchema, async (tree) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("save_program_tree", { p: tree });
  if (error) rethrowDb(error, "That program wasn't found, or you don't have access to it.");
  revalidatePath("/coach/programs");
  revalidatePath(`/coach/programs/${tree.id}`);
  return { savedAt: new Date().toISOString() };
});

/** Duplicate a program as a new template ("save as template" when used on a client's program). */
export const duplicateProgram = formAction("duplicateProgram", duplicateProgramSchema, async ({ program_id, name }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data: source } = await supabase.from("programs").select("name").eq("id", program_id).maybeSingle();
  if (!source) throw new UserError("That program wasn't found.");
  const { data: id, error } = await supabase.rpc("clone_program", { p_source: program_id, p_name: name ?? `${source.name} (copy)` });
  if (error) rethrowDb(error, "That program wasn't found.");
  revalidatePath("/coach/programs");
  redirect(`/coach/programs/${id}`);
});

export interface AssignResult {
  programId: string;
}

/** Assign a template to a client: clones it into the client's own program and completes their previous one. */
export const assignProgram = formAction<typeof assignProgramSchema, AssignResult>("assignProgram", assignProgramSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data: template } = await supabase.from("programs").select("id, is_template, name").eq("id", input.program_id).maybeSingle();
  if (!template?.is_template) throw new UserError("Choose a template to assign.");

  const { data: id, error } = await supabase.rpc("clone_program", {
    p_source: input.program_id,
    p_name: template.name,
    p_target_client: input.client_id,
    p_start_date: input.start_date,
    p_weekdays: input.weekdays,
  });
  if (error) rethrowDb(error, "That client or program wasn't found.");

  revalidatePath("/coach/programs");
  revalidatePath(`/coach/clients/${input.client_id}`);
  return { message: "Program assigned. It shows on their Train tab straight away.", data: { programId: id } };
});

/** Finish or cancel a client's program (it stays visible in their history). */
export const endProgram = formAction("endProgram", endProgramSchema, async ({ program_id, outcome }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("programs").update({ status: outcome }).eq("id", program_id).eq("is_template", false).select("id, client_id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That program wasn't found.");
  revalidatePath("/coach/programs");
  if (data.client_id) revalidatePath(`/coach/clients/${data.client_id}`);
  return { message: outcome === "completed" ? "Program marked complete." : "Program cancelled." };
});

export const deleteProgram = formAction("deleteProgram", deleteProgramSchema, async ({ program_id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("programs").delete().eq("id", program_id).eq("is_template", true).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("Only templates can be deleted. End a client's program instead.");
  revalidatePath("/coach/programs");
  redirect("/coach/programs");
});
