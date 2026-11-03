"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireUser } from "@/lib/auth/session";
import { todayIn } from "@/lib/format/au";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { commentOnSessionSchema, deleteCommentSchema, readinessSchema, toggleReactionSchema } from "@/lib/validation/feedback";

/** Who is writing, and whose workout it is. Row-level security decides whether they may: a stranger finds no such workout. */
async function context(sessionId: string) {
  const user = await requireUser();
  const supabase = await supabaseServer();
  const role = user.profile?.role;
  if (role !== "coach" && role !== "client") throw new UserError("You can't do that here.");
  const { data: session } = await supabase.from("workout_sessions").select("id, client_id, completed_at").eq("id", sessionId).maybeSingle();
  if (!session || !session.completed_at) throw new UserError("That workout wasn't found.");
  const { data: client } = await supabase.from("clients").select("id, coach_id, profile_id, full_name").eq("id", session.client_id).maybeSingle();
  if (!client) throw new UserError("That workout wasn't found.");
  return { user, supabase, role, session, client, fullName: user.profile?.full_name ?? "" };
}

async function tell(c: Awaited<ReturnType<typeof context>>) {
  if (c.role === "coach" && c.client.profile_id) await createNotification(c.client.profile_id, notify.sessionFeedbackToClient(c.fullName, c.session.id), { session_id: c.session.id });
  if (c.role === "client") await createNotification(c.client.coach_id, notify.sessionFeedbackToCoach(c.client.full_name, c.client.id, c.session.id), { session_id: c.session.id });
}

const refresh = (clientId: string, sessionId: string) => {
  revalidatePath(`/client/train/session/${sessionId}`);
  revalidatePath(`/coach/clients/${clientId}/sessions/${sessionId}`);
};

/** React to a workout (or one of its personal bests), or take your own reaction back. One of each kind per person. */
export const toggleReaction = jsonAction("toggleReaction", toggleReactionSchema, async ({ session_id, record_id, reaction }) => {
  const c = await context(session_id);
  let q = c.supabase.from("session_reactions").select("id").eq("session_id", session_id).eq("author_id", c.user.id).eq("reaction", reaction);
  q = record_id ? q.eq("record_id", record_id) : q.is("record_id", null);
  const { data: mine } = await q.maybeSingle();
  if (mine) {
    const { error } = await c.supabase.from("session_reactions").delete().eq("id", mine.id);
    if (error) rethrowDb(error);
    refresh(c.client.id, session_id);
    return { on: false };
  }
  const { error } = await c.supabase.from("session_reactions").insert({ client_id: c.client.id, session_id, record_id: record_id ?? null, author_id: c.user.id, author_role: c.role, reaction });
  if (error) rethrowDb(error, "You can't react to that.");
  await tell(c);
  refresh(c.client.id, session_id);
  return { on: true };
});

export const commentOnSession = jsonAction("commentOnSession", commentOnSessionSchema, async ({ session_id, record_id, body }) => {
  const c = await context(session_id);
  const { data, error } = await c.supabase.from("session_comments").insert({ client_id: c.client.id, session_id, record_id: record_id ?? null, author_id: c.user.id, author_role: c.role, body }).select("id, created_at").single();
  if (error) rethrowDb(error, "You can't comment on that.");
  await tell(c);
  refresh(c.client.id, session_id);
  return { id: data.id, authorRole: c.role, body, createdAt: data.created_at, recordId: record_id ?? null, mine: true };
});

export const deleteSessionComment = jsonAction("deleteSessionComment", deleteCommentSchema, async ({ comment_id }) => {
  await requireUser();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("session_comments").delete().eq("id", comment_id).select("client_id, session_id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That comment wasn't found.");
  refresh(data.client_id, data.session_id);
  return { id: comment_id };
});

/** Save today's three optional taps (or change them). Never required for anything. */
export const saveReadiness = jsonAction("saveReadiness", readinessSchema, async (input) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("readiness_checks").upsert({ client_id: ctx.client.id, check_date: todayIn(ctx.profile.timezone), sleep: input.sleep, soreness: input.soreness, energy: input.energy }, { onConflict: "client_id,check_date" });
  if (error) rethrowDb(error, "We couldn't save that.");
  return { saved: true };
});
