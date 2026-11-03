"use server";

import { plural } from "@/lib/format/plural";
import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireUser } from "@/lib/auth/session";
import { MEDIA_LIMITS } from "@/lib/config";
import { log } from "@/lib/logger";
import { checkMedia, isMediaPathFor, mediaPath, SESSION_MEDIA_BUCKET, thumbPath } from "@/lib/media/rules";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { beginMediaSchema, finishMediaSchema, mediaCommentSchema, mediaIdSchema } from "@/lib/validation/training";

/**
 * Step 1 of attaching a photo or video: check it is allowed, record it as "pending", and hand back one-time upload links so the
 * file goes straight from the phone to private storage (never through this server). Nothing is visible to the coach until step 2.
 */
export const beginMediaUpload = jsonAction("beginMediaUpload", beginMediaSchema, async (input) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const check = checkMedia({ type: input.mime_type, size: input.bytes }, input.duration_seconds ?? null);
  if (!check.ok) throw new UserError(check.reason);

  const { data: session } = await supabase.from("workout_sessions").select("id").eq("id", input.session_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!session) throw new UserError("That workout wasn't found.");
  const { count } = await supabase.from("session_media").select("id", { count: "exact", head: true }).eq("session_id", input.session_id);
  if ((count ?? 0) >= MEDIA_LIMITS.maxPerSession) throw new UserError(`A workout can hold up to ${plural(MEDIA_LIMITS.maxPerSession, "photo")} and videos.`);

  const id = crypto.randomUUID();
  const path = mediaPath(ctx.client.id, input.session_id, id, input.mime_type);
  if (!path) throw new UserError("That kind of file isn't supported.");
  const thumb = thumbPath(ctx.client.id, input.session_id, id);

  const { error } = await supabase.from("session_media").insert({
    id,
    client_id: ctx.client.id,
    session_id: input.session_id,
    exercise_id: input.exercise_id ?? null,
    set_number: input.set_number ?? null,
    kind: check.kind,
    storage_path: path,
    mime_type: input.mime_type,
    bytes: input.bytes,
    duration_seconds: input.duration_seconds ?? null,
    caption: input.caption,
  });
  if (error) rethrowDb(error, "That workout wasn't found.");

  const storage = supabase.storage.from(SESSION_MEDIA_BUCKET);
  const [file, thumbUrl] = await Promise.all([storage.createSignedUploadUrl(path), storage.createSignedUploadUrl(thumb)]);
  if (file.error || !file.data) {
    await supabase.from("session_media").delete().eq("id", id);
    throw new UserError("We couldn't start that upload. Please try again.");
  }
  return { id, path, upload: { url: file.data.signedUrl, token: file.data.token }, thumb: thumbUrl.data ? { path: thumb, url: thumbUrl.data.signedUrl, token: thumbUrl.data.token } : null };
});

/** Step 2: the file has arrived. Check it really is there before anyone (the coach) can see it. */
export const finishMediaUpload = jsonAction("finishMediaUpload", finishMediaSchema, async ({ media_id, has_thumb, caption }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: row } = await supabase.from("session_media").select("id, session_id, storage_path").eq("id", media_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!row || !isMediaPathFor(ctx.client.id, row.session_id, row.storage_path)) throw new UserError("That upload wasn't found.");
  const storage = supabase.storage.from(SESSION_MEDIA_BUCKET);
  const { data: there } = await storage.exists(row.storage_path);
  if (!there) throw new UserError("The file didn't arrive. Please try again.");
  const thumb = thumbPath(ctx.client.id, row.session_id, row.id);
  const hasThumb = has_thumb && (await storage.exists(thumb)).data === true;
  const { error } = await supabase.from("session_media").update({ status: "uploaded", thumb_path: hasThumb ? thumb : null, ...(caption !== undefined ? { caption } : {}) }).eq("id", row.id);
  if (error) rethrowDb(error);
  revalidatePath(`/client/train/session/${row.session_id}`);
  revalidatePath(`/coach/clients/${ctx.client.id}/sessions/${row.session_id}`);
  return { id: row.id };
});

/** Remove one of your own photos or videos: the file first, then the record. */
export const deleteSessionMedia = jsonAction("deleteSessionMedia", mediaIdSchema, async ({ media_id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: row } = await supabase.from("session_media").select("id, session_id, storage_path, thumb_path").eq("id", media_id).eq("client_id", ctx.client.id).maybeSingle();
  if (!row) throw new UserError("That wasn't found.");
  const removed = await supabase.storage.from(SESSION_MEDIA_BUCKET).remove([row.storage_path, ...(row.thumb_path ? [row.thumb_path] : [])]);
  if (removed.error) log.warn("media.remove_failed", { code: "storage" });
  const { error } = await supabase.from("session_media").delete().eq("id", row.id);
  if (error) rethrowDb(error);
  revalidatePath(`/client/train/session/${row.session_id}`);
  return { id: row.id };
});

/** A comment on a piece of media, by the coach (or the client in reply). The other person gets a quiet notification. */
export const commentOnMedia = jsonAction("commentOnMedia", mediaCommentSchema, async ({ media_id, body }) => {
  const user = await requireUser();
  const supabase = await supabaseServer();
  const { data: profile } = await supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle();
  if (!profile || (profile.role !== "coach" && profile.role !== "client")) throw new UserError("You can't comment here.");
  // Row-level security decides who may see the media; a stranger finds nothing.
  const { data: media } = await supabase.from("session_media").select("id, client_id, session_id").eq("id", media_id).maybeSingle();
  if (!media) throw new UserError("That wasn't found.");
  const { data: comment, error } = await supabase.from("session_media_comments").insert({ media_id, author_id: user.id, author_role: profile.role, body }).select("id, created_at").single();
  if (error) rethrowDb(error, "You can't comment on that.");

  const { data: client } = await supabase.from("clients").select("id, coach_id, profile_id, full_name").eq("id", media.client_id).maybeSingle();
  if (client) {
    if (profile.role === "coach" && client.profile_id) await createNotification(client.profile_id, notify.mediaCommentToClient(profile.full_name, media.session_id), { media_id });
    if (profile.role === "client") await createNotification(client.coach_id, notify.mediaReplyToCoach(client.full_name, client.id, media.session_id), { media_id });
  }
  revalidatePath(`/client/train/session/${media.session_id}`);
  revalidatePath(`/coach/clients/${media.client_id}/sessions/${media.session_id}`);
  return { id: comment.id, authorRole: profile.role as "coach" | "client", body, createdAt: comment.created_at, mine: true };
});
