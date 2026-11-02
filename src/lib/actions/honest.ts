"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { recordEvent } from "@/lib/analytics/record";
import { requireClient, requireCoach } from "@/lib/auth/session";
import { ensureThread } from "@/lib/data/messages";
import { addDays, todayIn } from "@/lib/format/au";
import { notify } from "@/lib/notifications/content";
import { flagByRequest, screenAndFlag, type FlagTarget } from "@/lib/safety/raise";
import { mergeHits, screenText, type SafetyCategory } from "@/lib/safety/screen";
import { supportAfterWriting } from "@/lib/safety/writing";
import { supportLevel, type SupportLevel } from "@/lib/safety/support";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { entryIdSchema, helpNowSchema, journalReleaseSchema, journalSchema, quickLogSchema, tellCoachSchema } from "@/lib/validation/honest";

const LOCKED = "You've already shared this with your coach, so it can't be changed now. You can always add a new note.";

type Ctx = Awaited<ReturnType<typeof requireClient>>;

const target = (ctx: Ctx, sourceType: FlagTarget["sourceType"], sourceId: string): FlagTarget => ({
  coachId: ctx.client.coach_id,
  clientId: ctx.client.id,
  clientName: ctx.client.full_name,
  sourceType,
  sourceId,
});

/** Screens what was just written and works out what the CLIENT is shown (see supportAfterWriting). Shared notes flag urgent things only; the rest wait for release. */
const screenWriting = (ctx: Ctx, source: "journal" | "quick_log", id: string, text: string | null, visibility: "coach" | "private"): Promise<SupportLevel> =>
  supportAfterWriting({ text, visibility, flag: (t) => screenAndFlag({ ...target(ctx, source, id), texts: [t], urgentOnly: true }) });

// --- quick log -----------------------------------------------------------------------------------------------------
/**
 * Saves one day's quick log (today or yesterday, so a missed evening can be filled in the next morning). Nothing in the
 * app reads a quick log to score anyone: an off day changes no streak, no consistency, no milestone (D-126).
 */
export const saveQuickLog = jsonAction("saveQuickLog", quickLogSchema, async (input) => {
  const ctx = await requireClient();
  const today = todayIn(ctx.profile.timezone);
  if (input.log_date > today || input.log_date < addDays(today, -1)) throw new UserError("You can log today or yesterday.");
  const supabase = await supabaseServer();
  const note = input.note?.trim() || null;
  const { data, error } = await supabase
    .from("quick_logs")
    .upsert(
      { client_id: ctx.client.id, log_date: input.log_date, training: input.training ?? null, nutrition: input.nutrition ?? null, reasons: input.reasons, note, visibility: input.visibility },
      { onConflict: "client_id,log_date" },
    )
    .select("id")
    .single();
  if (error) rethrowDb(error, LOCKED);

  const support = await screenWriting(ctx, "quick_log", data.id, note, input.visibility);
  // A private log leaves no event at all: the coach can read events about their clients, and that a client wrote something
  // privately is the client's business (D-126).
  if (input.visibility === "coach") await recordEvent("quick_log_completed", ctx.client.id);
  revalidatePath("/client");
  revalidatePath("/client/log");
  return { id: data.id, support };
});

export const deleteQuickLog = jsonAction("deleteQuickLog", entryIdSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("quick_logs").delete().eq("id", id).eq("client_id", ctx.client.id).select("id");
  if (error) rethrowDb(error, LOCKED);
  if (!data?.length) throw new UserError(LOCKED);
  revalidatePath("/client");
  revalidatePath("/client/log");
});

// --- journal -------------------------------------------------------------------------------------------------------
export const saveJournalEntry = jsonAction("saveJournalEntry", journalSchema, async (input) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  let id = input.id;
  if (id) {
    const { data, error } = await supabase.from("journal_entries").update({ body: input.body, visibility: input.visibility, themes: input.themes }).eq("id", id).eq("client_id", ctx.client.id).select("id");
    if (error) rethrowDb(error, LOCKED);
    if (!data?.length) throw new UserError(LOCKED);
  } else {
    const { data, error } = await supabase.from("journal_entries").insert({ client_id: ctx.client.id, body: input.body, visibility: input.visibility, themes: input.themes }).select("id").single();
    if (error) rethrowDb(error);
    id = data.id;
    if (input.visibility === "coach") await recordEvent("journal_entry_created", ctx.client.id);
  }
  const support = await screenWriting(ctx, "journal", id, input.body, input.visibility);
  revalidatePath("/client/journal");
  return { id, support };
});

export const deleteJournalEntry = jsonAction("deleteJournalEntry", entryIdSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("journal_entries").delete().eq("id", id).eq("client_id", ctx.client.id).select("id");
  if (error) rethrowDb(error, LOCKED);
  if (!data?.length) throw new UserError(LOCKED);
  revalidatePath("/client/journal");
});

// --- asking for a person --------------------------------------------------------------------------------------------
/**
 * "I need help now". Goes straight to the coach as a message (so it does not wait for any seal), raises an attention
 * flag and emails the coach straight away. What the client typed is in the thread, behind sign-in, and nowhere else.
 */
export const needHelpNow = jsonAction("needHelpNow", helpNowSchema, async ({ note }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  let threadId: string | null;
  try {
    threadId = await ensureThread(supabase, ctx.client.coach_id, ctx.client.id);
  } catch (e) {
    rethrowDb(e as { code?: string }, "You can't message this person.");
  }
  if (!threadId) throw new UserError("We couldn't reach your coach just now. If this is urgent, please call them, or Lifeline on 13 11 14, or 000.");

  const body = note ? `I need help now.\n\n${note}` : "I need help now.";
  const { data: row, error } = await supabase.from("messages").insert({ thread_id: threadId, client_id: ctx.client.id, sender_id: ctx.user.id, sender_role: "client", body }).select("id").single();
  if (error) rethrowDb(error, "You can't message this person.");

  const t = target(ctx, "message", row.id);
  await screenAndFlag({ ...t, texts: [note] });
  await flagByRequest(t, "other", notify.helpNow(ctx.client.full_name, ctx.client.id));
  await recordEvent("help_now_used", ctx.client.id);
  revalidatePath("/client/chat");
  return { coachName: ctx.coachName };
});

/**
 * One tap after the app showed support numbers for something the client kept private: tell the coach they could use a
 * conversation. It shares that, not the text: the entry stays "Just for me" and the coach still cannot read it.
 */
export const tellCoachSupportNeeded = jsonAction("tellCoachSupportNeeded", tellCoachSchema, async ({ source, id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const read = source === "journal" ? await supabase.from("journal_entries").select("body").eq("id", id).eq("client_id", ctx.client.id).maybeSingle() : await supabase.from("quick_logs").select("note").eq("id", id).eq("client_id", ctx.client.id).maybeSingle();
  if (read.error) rethrowDb(read.error);
  if (!read.data) throw new UserError("That note wasn't found.");
  const text = "body" in read.data ? read.data.body : read.data.note;
  const level = supportLevel(mergeHits([screenText(text ?? "")]));
  const category: SafetyCategory = level === "crisis" ? "self_harm" : level === "eating" ? "disordered_eating" : "other";
  await flagByRequest(target(ctx, source, id), category);
  return { coachName: ctx.coachName };
});

// --- the coach's side ---------------------------------------------------------------------------------------------
/** When a coach may read what clients share with them: once the client sends their check-in (default), or at once. */
export const setJournalRelease = jsonAction("setJournalRelease", journalReleaseSchema, async ({ journal_release }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("coach_settings").upsert({ coach_id: ctx.coach.id, journal_release }, { onConflict: "coach_id" });
  if (error) rethrowDb(error, "Those settings couldn't be saved.");
  revalidatePath("/coach/settings");
  revalidatePath("/client/journal");
});
