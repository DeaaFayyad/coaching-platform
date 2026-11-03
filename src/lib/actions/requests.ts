"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireCoach } from "@/lib/auth/session";
import { listRequestTemplates } from "@/lib/data/requests";
import { getCoachPickerContext, listExercises } from "@/lib/data/training";
import { log } from "@/lib/logger";
import { checkMedia, isRequestMediaPathFor, REQUEST_MEDIA_BUCKET, requestMediaPath, requestThumbPath } from "@/lib/media/rules";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { effectiveReminder } from "@/lib/requests/resolve";
import { TYPE_SPECS } from "@/lib/requests/spec";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import {
  addVideoNoteSchema,
  beginRequestUploadSchema,
  createRequestsSchema,
  deleteVideoNoteSchema,
  finishRequestUploadSchema,
  numberAnswerSchema,
  requestEventSchema,
  requestIdSchema,
  reviewSchema,
  saveTemplateSchema,
  setRequestStatusSchema,
  suggestionDecisionSchema,
  templateIdSchema,
  textAnswerSchema,
} from "@/lib/validation/requests";

const refresh = (clientId?: string) => {
  // The whole coach layout too: its menu shows how many answers are waiting for review.
  revalidatePath("/coach", "layout");
  revalidatePath("/coach/requests");
  revalidatePath("/client");
  revalidatePath("/client/requests");
  if (clientId) revalidatePath(`/coach/clients/${clientId}`);
};

// --- the coach asks ---------------------------------------------------------------------------------------------

/**
 * Ask one client, or several at once, for something. One request per client (they share a batch id), each starting open. The
 * clients each get one quiet in-app notification that says who asked and nothing about what.
 */
export const createRequests = jsonAction("createRequests", createRequestsSchema, async (input) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const ids = [...new Set(input.client_ids)];
  // Row-level security shows a coach only their own clients, so anyone not found is not theirs.
  const { data: clients, error: clientError } = await supabase.from("clients").select("id, profile_id").in("id", ids);
  if (clientError) rethrowDb(clientError);
  if (clients.length !== ids.length) throw new UserError("One of those clients wasn't found.");
  if (input.exercise_id) {
    const { data: exercise } = await supabase.from("exercises").select("id").eq("id", input.exercise_id).maybeSingle();
    if (!exercise) throw new UserError("That exercise isn't available.");
  }

  const batch = ids.length > 1 ? crypto.randomUUID() : null;
  const { data: created, error } = await supabase
    .from("coach_requests")
    .insert(
      ids.map((client_id) => ({
        coach_id: ctx.coach.id,
        client_id,
        batch_id: batch,
        template_id: input.template_id ?? null,
        type: input.type,
        title: input.title,
        instructions: input.instructions,
        exercise_id: input.exercise_id ?? null,
        exercise_label: input.exercise_label,
        example_url: input.example_url ?? null,
        due_kind: input.due_kind,
        due_on: input.due_kind === "by_date" ? (input.due_on ?? null) : null,
        // "When they reach this exercise" needs an exercise; without one it becomes "during any workout" rather than blocking the request.
        reminder_mode: effectiveReminder(input.reminder_mode, input.exercise_id),
        repeat_until_done: input.repeat_until_done,
        repeat_cap: input.repeat_cap,
        origin: input.origin,
        session_id: input.session_id ?? null,
      })),
    )
    .select("id, client_id");
  if (error) rethrowDb(error, "We couldn't send that request.");

  if (input.suggestion_key && ids.length === 1) await supabase.from("request_suggestions").upsert({ coach_id: ctx.coach.id, client_id: ids[0], key: input.suggestion_key, decision: "sent" });
  for (const c of clients) if (c.profile_id) await createNotification(c.profile_id, notify.requestNewToClient(ctx.profile.full_name, 1), { request_batch: batch ?? created.find((r) => r.client_id === c.id)?.id ?? "" });
  for (const id of ids) refresh(id);
  return { count: created.length, ids: created.map((r) => r.id) };
});

export const saveRequestTemplate = jsonAction("saveRequestTemplate", saveTemplateSchema, async (input) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("request_templates").insert({ coach_id: ctx.coach.id, ...input, example_url: input.example_url ?? null }).select("id").single();
  if (error) rethrowDb(error, "We couldn't save that template.");
  revalidatePath("/coach/requests");
  return { id: data.id };
});

export const deleteRequestTemplate = jsonAction("deleteRequestTemplate", templateIdSchema, async ({ template_id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("request_templates").delete().eq("id", template_id);
  if (error) rethrowDb(error);
  revalidatePath("/coach/requests");
  return { id: template_id };
});

/** Close a request (no longer needed) or open it again. The other statuses are moved by the answers themselves. */
export const setRequestStatus = jsonAction("setRequestStatus", setRequestStatusSchema, async ({ request_id, status }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("coach_requests").update({ status, closed_at: status === "closed" ? new Date().toISOString() : null }).eq("id", request_id).select("client_id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That request wasn't found.");
  refresh(data.client_id);
  revalidatePath(`/coach/requests/${request_id}`);
  return { id: request_id, status };
});

/** "Looks good" or "Please redo" (with the reason) on a finished answer. The client gets a quiet notification that says only that you did. */
export const reviewSubmission = jsonAction("reviewSubmission", reviewSchema, async ({ submission_id, verdict, comment }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data: sub, error } = await supabase.from("request_submissions").update({ verdict, review_comment: comment }).eq("id", submission_id).select("id, request_id, client_id").maybeSingle();
  if (error) rethrowDb(error, "We couldn't save your review.");
  if (!sub) throw new UserError("That answer wasn't found.");
  const { data: client } = await supabase.from("clients").select("profile_id").eq("id", sub.client_id).maybeSingle();
  if (client?.profile_id) await createNotification(client.profile_id, notify.requestReviewedToClient(ctx.profile.full_name, verdict === "redo", sub.request_id), { request_id: sub.request_id });
  refresh(sub.client_id);
  revalidatePath(`/coach/requests/${sub.request_id}`);
  revalidatePath(`/client/requests/${sub.request_id}`);
  return { requestId: sub.request_id };
});

/** The coach dismissed a suggestion (so it isn't offered again). Sending one is done by the form that makes the request. */
export const decideSuggestion = jsonAction("decideSuggestion", suggestionDecisionSchema, async ({ client_id, key, decision }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("request_suggestions").upsert({ coach_id: ctx.coach.id, client_id, key, decision });
  if (error) rethrowDb(error);
  revalidatePath(`/coach/clients/${client_id}`);
  return { key };
});

// --- the client answers -----------------------------------------------------------------------------------------

async function ownRequest(requestId: string, clientId: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("coach_requests").select("id, type, status, coach_id, title").eq("id", requestId).eq("client_id", clientId).maybeSingle();
  if (!data) throw new UserError("That request wasn't found.");
  if (data.status === "closed" || data.status === "reviewed") throw new UserError("Your coach has finished with this one.");
  return { supabase, request: data };
}

async function tellCoach(clientName: string, coachId: string, requestId: string) {
  await createNotification(coachId, notify.requestSubmittedToCoach(clientName, requestId), { request_id: requestId });
  revalidatePath("/coach/requests");
  revalidatePath(`/coach/requests/${requestId}`);
  revalidatePath("/client");
  revalidatePath("/client/requests");
}

export const submitTextAnswer = jsonAction("submitTextAnswer", textAnswerSchema, async ({ request_id, body }) => {
  const ctx = await requireClient();
  const { supabase, request } = await ownRequest(request_id, ctx.client.id);
  if (!TYPE_SPECS[request.type as keyof typeof TYPE_SPECS]?.answers.includes("text")) throw new UserError("This one needs a different kind of answer.");
  const { error } = await supabase.from("request_submissions").insert({ request_id, client_id: ctx.client.id, kind: "text", body, status: "uploaded" });
  if (error) rethrowDb(error, "We couldn't send that.");
  await tellCoach(ctx.client.full_name, request.coach_id, request_id);
  return { id: request_id };
});

export const submitNumberAnswer = jsonAction("submitNumberAnswer", numberAnswerSchema, async ({ request_id, value, unit }) => {
  const ctx = await requireClient();
  const { supabase, request } = await ownRequest(request_id, ctx.client.id);
  if (!TYPE_SPECS[request.type as keyof typeof TYPE_SPECS]?.answers.includes("number")) throw new UserError("This one needs a different kind of answer.");
  const { error } = await supabase.from("request_submissions").insert({ request_id, client_id: ctx.client.id, kind: "number", value, unit, status: "uploaded" });
  if (error) rethrowDb(error, "We couldn't send that.");
  await tellCoach(ctx.client.full_name, request.coach_id, request_id);
  return { id: request_id };
});

/**
 * Step 1 of sending a photo or video: check it is allowed, record the answer as "pending", and hand back one-time upload links so the
 * file goes straight to private storage. The coach sees nothing until step 2 confirms the file arrived.
 */
export const beginRequestUpload = jsonAction("beginRequestUpload", beginRequestUploadSchema, async (input) => {
  const ctx = await requireClient();
  const check = checkMedia({ type: input.mime_type, size: input.bytes }, input.duration_seconds ?? null);
  if (!check.ok) throw new UserError(check.reason);
  const { supabase, request } = await ownRequest(input.request_id, ctx.client.id);
  const accepts = TYPE_SPECS[request.type as keyof typeof TYPE_SPECS]?.answers ?? [];
  if (!accepts.includes(check.kind)) throw new UserError(check.kind === "video" ? "This one needs a photo, not a video." : "This one needs a video, not a photo.");

  const id = crypto.randomUUID();
  const path = requestMediaPath(ctx.client.id, input.request_id, id, input.mime_type);
  if (!path) throw new UserError("That kind of file isn't supported.");
  const thumb = requestThumbPath(ctx.client.id, input.request_id, id);
  const { error } = await supabase.from("request_submissions").insert({
    id,
    request_id: input.request_id,
    client_id: ctx.client.id,
    kind: check.kind,
    storage_path: path,
    mime_type: input.mime_type,
    bytes: input.bytes,
    duration_seconds: input.duration_seconds ?? null,
    status: "pending",
  });
  if (error) rethrowDb(error, "We couldn't start that upload.");

  const storage = supabase.storage.from(REQUEST_MEDIA_BUCKET);
  const [file, thumbUrl] = await Promise.all([storage.createSignedUploadUrl(path), storage.createSignedUploadUrl(thumb)]);
  if (file.error || !file.data) {
    await supabase.from("request_submissions").delete().eq("id", id);
    throw new UserError("We couldn't start that upload. Please try again.");
  }
  return { id, path, upload: { url: file.data.signedUrl, token: file.data.token }, thumb: thumbUrl.data ? { path: thumb, url: thumbUrl.data.signedUrl, token: thumbUrl.data.token } : null };
});

/** Step 2: the file has arrived. Check it is really there, then it becomes the answer and the coach is told. */
export const finishRequestUpload = jsonAction("finishRequestUpload", finishRequestUploadSchema, async ({ submission_id, has_thumb }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: row } = await supabase.from("request_submissions").select("id, request_id, storage_path").eq("id", submission_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!row?.storage_path || !isRequestMediaPathFor(ctx.client.id, row.request_id, row.storage_path)) throw new UserError("That upload wasn't found.");
  const storage = supabase.storage.from(REQUEST_MEDIA_BUCKET);
  const { data: there } = await storage.exists(row.storage_path);
  if (!there) throw new UserError("The file didn't arrive. Please try again.");
  const thumb = requestThumbPath(ctx.client.id, row.request_id, row.id);
  const hasThumb = has_thumb && (await storage.exists(thumb)).data === true;
  const { error } = await supabase.from("request_submissions").update({ status: "uploaded", thumb_path: hasThumb ? thumb : null }).eq("id", row.id);
  if (error) rethrowDb(error);
  const { data: request } = await supabase.from("coach_requests").select("coach_id").eq("id", row.request_id).maybeSingle();
  if (request) await tellCoach(ctx.client.full_name, request.coach_id, row.request_id);
  return { id: row.id, requestId: row.request_id };
});

/** Take back an answer you sent, while the coach hasn't reviewed it: the file first, then the record. */
export const withdrawSubmission = jsonAction("withdrawSubmission", requestIdSchema, async ({ request_id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: rows } = await supabase.from("request_submissions").select("id, storage_path, thumb_path, verdict").eq("request_id", request_id).eq("client_id", ctx.client.id);
  const own = (rows ?? []).filter((r) => r.verdict === null);
  if (own.length === 0) throw new UserError("There's nothing to take back.");
  const paths = own.flatMap((r) => [r.storage_path, r.thumb_path]).filter((p): p is string => !!p);
  if (paths.length > 0) {
    const removed = await supabase.storage.from(REQUEST_MEDIA_BUCKET).remove(paths);
    if (removed.error) log.warn("request.remove_failed", { code: "storage" });
  }
  const { error } = await supabase.from("request_submissions").delete().in("id", own.map((r) => r.id));
  if (error) rethrowDb(error);
  // (With the answer gone the database puts the request back to waiting.)
  refresh();
  revalidatePath(`/client/requests/${request_id}`);
  return { id: request_id };
});

/** What a client did with a reminder: counted, never read. Failing to record it never gets in the way. */
export const recordRequestEvent = jsonAction("recordRequestEvent", requestEventSchema, async (input) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("request_events").insert({ request_id: input.request_id, client_id: ctx.client.id, session_id: input.session_id ?? null, kind: input.kind, reason: input.reason ?? null, surface: input.surface });
  if (error) log.warn("request.event_failed", { code: error.code ?? "unknown" });
  if (input.kind === "cant") revalidatePath("/coach/requests");
  return { ok: !error };
});

/** What the Request form needs, fetched when it opens (the exercise list is large, so it is not sent with every page). */
export const loadRequestForm = jsonAction("loadRequestForm", z.object({}), async () => {
  await requireCoach();
  const supabase = await supabaseServer();
  const [exercises, picker, templates, clients] = await Promise.all([
    listExercises(supabase),
    getCoachPickerContext(supabase),
    listRequestTemplates(supabase),
    supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(500),
  ]);
  if (clients.error) rethrowDb(clients.error);
  return {
    exercises: exercises.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, archived: e.archived, exercise_type: e.exercise_type, aliases: e.aliases, source: e.source, popular: e.popular, owner_coach_id: e.owner_coach_id })),
    recentIds: picker.recentIds,
    favouriteIds: picker.favouriteIds,
    templates,
    clients: clients.data.map((c) => ({ id: c.id, name: c.full_name })),
  };
});

/** A coach's note at one moment of a client's form-check video. The client reads it with the rest of the review. */
export const addVideoNote = jsonAction("addVideoNote", addVideoNoteSchema, async ({ submission_id, at_seconds, body }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { data: sub } = await supabase.from("request_submissions").select("id, client_id, request_id").eq("id", submission_id).maybeSingle();
  if (!sub) throw new UserError("That video wasn't found.");
  const { data, error } = await supabase.from("request_submission_notes").insert({ submission_id, client_id: sub.client_id, author_id: ctx.user.id, at_seconds: Math.round(at_seconds * 10) / 10, body }).select("id, at_seconds, body").single();
  if (error) rethrowDb(error, "You can't add a note to that.");
  revalidatePath(`/coach/requests/${sub.request_id}`);
  revalidatePath(`/client/requests/${sub.request_id}`);
  return { id: data.id, at: Number(data.at_seconds), body: data.body };
});

export const deleteVideoNote = jsonAction("deleteVideoNote", deleteVideoNoteSchema, async ({ note_id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("request_submission_notes").delete().eq("id", note_id).select("submission_id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That note wasn't found.");
  return { id: note_id };
});
