"use server";

import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireUser, requireClient, requireCoach } from "@/lib/auth/session";
import { ATTACHMENT_BUCKET, toViews } from "@/lib/data/messages";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { screenAndFlag } from "@/lib/safety/raise";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { conversationSchema, emptySchema, markNotificationSchema, messagesAfterSchema, sendMessageSchema } from "@/lib/validation/checkins";

type Side = "coach" | "client";

/** Works out who is talking to whom from the signed-in session. A client can only ever message their own coach. */
async function participants(clientIdFromInput?: string) {
  const user = await requireUser();
  const side: Side = user.profile?.role === "coach" ? "coach" : "client";
  if (side === "client") {
    const ctx = await requireClient();
    return { side, userId: ctx.user.id, clientId: ctx.client.id, coachId: ctx.client.coach_id, clientName: ctx.client.full_name, clientProfileId: ctx.user.id, coachName: ctx.coachName };
  }
  const ctx = await requireCoach();
  if (!clientIdFromInput) throw new UserError("Choose a client.");
  const supabase = await supabaseServer();
  const { data: client } = await supabase.from("clients").select("id, full_name, profile_id").eq("id", clientIdFromInput).maybeSingle();
  if (!client) throw new UserError("That client wasn't found.");
  return { side, userId: ctx.user.id, clientId: client.id, coachId: ctx.coach.id, clientName: client.full_name, clientProfileId: client.profile_id, coachName: ctx.coach.business_name || ctx.profile.full_name };
}

export const sendMessage = jsonAction("sendMessage", sendMessageSchema, async ({ client_id, body, attachment_path, draft_source }) => {
  const p = await participants(client_id);
  const supabase = await supabaseServer();
  if (attachment_path && !attachment_path.toLowerCase().startsWith(`${p.clientId.toLowerCase()}/`)) throw new UserError("That attachment isn't yours.");

  // One thread per client, created on the first message.
  let threadId: string | undefined;
  const existing = await supabase.from("threads").select("id").eq("client_id", p.clientId).maybeSingle();
  if (existing.error) rethrowDb(existing.error);
  threadId = existing.data?.id;
  if (!threadId) {
    const created = await supabase.from("threads").insert({ coach_id: p.coachId, client_id: p.clientId }).select("id").single();
    if (created.error?.code === "23505") {
      threadId = (await supabase.from("threads").select("id").eq("client_id", p.clientId).single()).data?.id;
    } else if (created.error) {
      rethrowDb(created.error, "You can't message this person.");
    } else {
      threadId = created.data.id;
    }
  }
  if (!threadId) throw new UserError("You can't message this person.");

  if (attachment_path) {
    const { data: exists } = await supabase.storage.from(ATTACHMENT_BUCKET).exists(attachment_path);
    if (!exists) throw new UserError("The photo didn't finish uploading. Please try again.");
  }

  const { data: row, error } = await supabase
    .from("messages")
    .insert({ thread_id: threadId, client_id: p.clientId, sender_id: p.userId, sender_role: p.side, body, attachment_path: attachment_path ?? null, draft_source: p.side === "coach" ? (draft_source ?? null) : null })
    .select("*")
    .single();
  if (error) rethrowDb(error, "You can't message this person.");

  // After the message is safely stored. Neither step can fail the send.
  if (p.side === "client") {
    await screenAndFlag({ coachId: p.coachId, clientId: p.clientId, clientName: p.clientName, sourceType: "message", sourceId: row.id, texts: [body] });
    await createNotification(p.coachId, notify.newMessageToCoach(p.clientName, p.clientId), { thread_id: threadId, client_id: p.clientId });
  } else if (p.clientProfileId) {
    await createNotification(p.clientProfileId, notify.newMessageToClient(p.coachName), { thread_id: threadId });
  }

  const [view] = await toViews(supabase, [row], p.side);
  return view;
});

/** Marks the other person's messages as read; returns how many changed. */
export const markConversationRead = jsonAction("markConversationRead", conversationSchema, async ({ client_id }) => {
  const p = await participants(client_id);
  const supabase = await supabaseServer();
  const { data: thread } = await supabase.from("threads").select("id").eq("client_id", p.clientId).maybeSingle();
  if (!thread) return 0;
  const { data, error } = await supabase.rpc("mark_thread_read", { p_thread_id: thread.id });
  if (error) rethrowDb(error);
  return data ?? 0;
});

/** Messages newer than `after`, for the live view. Realtime is a nudge; this is where the data actually comes from. */
export const fetchNewMessages = jsonAction("fetchNewMessages", messagesAfterSchema, async ({ client_id, after }) => {
  const p = await participants(client_id);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("messages").select("*").eq("client_id", p.clientId).gt("created_at", after).order("created_at").limit(100);
  if (error) rethrowDb(error);
  return toViews(supabase, data, p.side);
});

// --- notifications -------------------------------------------------------------------------------------------------------
export const markNotificationRead = jsonAction("markNotificationRead", markNotificationSchema, async ({ id }) => {
  await requireUser();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  if (error) rethrowDb(error);
});

export const markAllNotificationsRead = jsonAction("markAllNotificationsRead", emptySchema, async () => {
  await requireUser();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (error) rethrowDb(error);
});
