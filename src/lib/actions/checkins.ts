"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { recordEvent } from "@/lib/analytics/record";
import { requireClient, requireCoach } from "@/lib/auth/session";
import { questionsFromSnapshot, saveFormSchema, submitCheckInSchema, validateAnswers } from "@/lib/checkins/validate";
import { ensureDefaultForm } from "@/lib/data/checkins";
import { toJson } from "@/lib/db/json";
import { todayIn } from "@/lib/format/au";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { gaveSpecifics } from "@/lib/honest/specifics";
import { screenAndFlag } from "@/lib/safety/raise";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { formIdSchema, resolveFlagSchema, reviewCheckInSchema, sendCheckInNowSchema, setScheduleSchema } from "@/lib/validation/checkins";

// --- forms (coach) ----------------------------------------------------------------------------------------------
export const saveCheckInForm = jsonAction("saveCheckInForm", saveFormSchema, async ({ id, name, description, questions }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  if (id) {
    const { data, error } = await supabase.from("check_in_forms").update({ name, description, questions: toJson(questions) }).eq("id", id).select("id").maybeSingle();
    if (error) rethrowDb(error, "That form wasn't found.");
    if (!data) throw new UserError("That form wasn't found.");
    revalidatePath("/coach/forms");
    return { id: data.id };
  }
  const { data, error } = await supabase.from("check_in_forms").insert({ coach_id: ctx.coach.id, name, description, questions: toJson(questions) }).select("id").single();
  if (error) rethrowDb(error);
  revalidatePath("/coach/forms");
  return { id: data.id };
});

export const archiveCheckInForm = formAction("archiveCheckInForm", formIdSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("check_in_forms").update({ archived_at: new Date().toISOString(), is_default: false }).eq("id", id).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That form wasn't found.");
  revalidatePath("/coach/forms");
  return { message: "Form archived. Past check-ins keep the questions they were sent with." };
});

export const setDefaultCheckInForm = formAction("setDefaultCheckInForm", formIdSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const cleared = await supabase.from("check_in_forms").update({ is_default: false }).eq("is_default", true);
  if (cleared.error) rethrowDb(cleared.error);
  const { data, error } = await supabase.from("check_in_forms").update({ is_default: true }).eq("id", id).is("archived_at", null).select("id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That form wasn't found.");
  revalidatePath("/coach/forms");
  return { message: "Default form updated." };
});

export const createStarterForm = formAction("createStarterForm", z.object({}), async () => {
  const ctx = await requireCoach();
  await ensureDefaultForm(await supabaseServer(), ctx.coach.id);
  revalidatePath("/coach/forms");
  return { message: "Starter form created." };
});

// --- scheduling (coach) -------------------------------------------------------------------------------------------
export const setCheckInSchedule = formAction("setCheckInSchedule", setScheduleSchema, async ({ client_id, form_id, weekday, active }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const formId = form_id ?? (await ensureDefaultForm(supabase, ctx.coach.id));
  const { error } = await supabase.from("check_in_schedules").upsert({ client_id, form_id: formId, weekday, active }, { onConflict: "client_id" });
  if (error) rethrowDb(error, "That client wasn't found.");
  revalidatePath(`/coach/clients/${client_id}`);
  return { message: active ? "Weekly check-in saved." : "Weekly check-ins paused." };
});

/** Sends a check-in today, outside the weekly schedule. */
export const sendCheckInNow = formAction("sendCheckInNow", sendCheckInNowSchema, async ({ client_id, form_id }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data: client } = await supabase.from("clients").select("id, profile_id").eq("id", client_id).maybeSingle();
  if (!client) throw new UserError("That client wasn't found.");
  const formId = form_id ?? (await ensureDefaultForm(supabase, ctx.coach.id));
  const { data: form } = await supabase.from("check_in_forms").select("id, name, questions").eq("id", formId).maybeSingle();
  if (!form) throw new UserError("That form wasn't found.");

  const { error } = await supabase.from("check_ins").insert({
    client_id,
    coach_id: ctx.coach.id,
    form_id: form.id,
    due_on: todayIn(ctx.profile.timezone),
    form_snapshot: toJson({ name: form.name, questions: form.questions }),
  });
  if (error?.code === "23505") throw new UserError("There's already a check-in for today.");
  if (error) rethrowDb(error);
  if (client.profile_id) await createNotification(client.profile_id, notify.checkInDue());
  revalidatePath(`/coach/clients/${client_id}`);
  return { message: client.profile_id ? "Check-in sent." : "Check-in created. They'll see it once they've joined." };
});

// --- answering (client) ---------------------------------------------------------------------------------------------
export const submitCheckIn = jsonAction("submitCheckIn", submitCheckInSchema, async ({ check_in_id, answers }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: ci } = await supabase.from("check_ins").select("id, form_snapshot").eq("id", check_in_id).eq("client_id", ctx.client.id).eq("state", "pending").maybeSingle();
  if (!ci) throw new UserError("That check-in isn't available any more.");

  // Validate against the questions this check-in actually asked (the frozen snapshot), never the live form.
  const questions = questionsFromSnapshot(ci.form_snapshot);
  const checked = validateAnswers(questions, answers);
  if (!checked.ok) {
    throw new UserError("Please check your answers.", Object.fromEntries(Object.entries(checked.errors).map(([k, v]) => [k, [v]])));
  }

  const { error } = await supabase.rpc("submit_check_in", { p_check_in_id: ci.id, p_answers: toJson(checked.answers), p_on: todayIn(ctx.profile.timezone) });
  if (error) rethrowDb(error, "That check-in isn't available any more.");

  // After the answers are safely stored: the safety screen, then tell the coach. Neither can fail the submission.
  await screenAndFlag({
    coachId: ctx.client.coach_id,
    clientId: ctx.client.id,
    clientName: ctx.client.full_name,
    sourceType: "check_in",
    sourceId: ci.id,
    texts: checked.answers.map((a) => a.value_text),
  });
  await createNotification(ctx.client.coach_id, notify.checkInSubmitted(ctx.client.full_name, ci.id), { check_in_id: ci.id, client_id: ctx.client.id });
  // Only whether they gave specifics (a yes/no), never what they wrote.
  await recordEvent("checkin_submitted", ctx.client.id, { specifics: gaveSpecifics(checked.answers) });

  revalidatePath("/client", "layout");
  revalidatePath("/coach", "layout");
  return { id: ci.id };
});

// --- reviewing (coach) ----------------------------------------------------------------------------------------------
export const reviewCheckIn = jsonAction("reviewCheckIn", reviewCheckInSchema, async ({ id, review_status, coach_notes }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("check_ins").update({ review_status }).eq("id", id).eq("state", "submitted").select("id, client_id").maybeSingle();
  if (error) rethrowDb(error, "That check-in wasn't found.");
  if (!data) throw new UserError("Only submitted check-ins can be reviewed.");
  if (coach_notes !== undefined) {
    const saved = await supabase.from("check_in_notes").upsert({ check_in_id: data.id, client_id: data.client_id, coach_id: ctx.coach.id, notes: coach_notes }, { onConflict: "check_in_id" });
    if (saved.error) rethrowDb(saved.error, "That check-in wasn't found.");
  }
  revalidatePath("/coach", "layout");
  return { id: data.id };
});

export const resolveFlag = jsonAction("resolveFlag", resolveFlagSchema, async ({ id }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("attention_flags")
    .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: ctx.user.id })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) rethrowDb(error, "That flag wasn't found.");
  if (!data) throw new UserError("That flag wasn't found.");
  revalidatePath("/coach", "layout");
});
