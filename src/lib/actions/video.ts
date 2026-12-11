"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { summariseVideo } from "@/lib/ai/features/video-summary";
import { storeDraft } from "@/lib/data/video-summary";
import { requireCoach, requireUser } from "@/lib/auth/session";
import type { TablesUpdate } from "@/lib/db/types";
import { appUrl } from "@/lib/env";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { z } from "zod";
import { beginVideoSchema, draftVideoSummarySchema, publishVideoSchema, saveVideoSummarySchema, transcriptSchema, videoChaptersSchema, videoCommentIdSchema, videoCommentSchema, videoDetailsSchema, videoIdSchema, watchProgressSchema } from "@/lib/validation/video";
import { grantPlayback } from "@/lib/video/playback";
import { getVideoProvider } from "@/lib/video/provider";
import { isComplete } from "@/lib/video/progress";
import { checkUpload, type VideoKind } from "@/lib/video/rules";
import { buildVtt, cuesToText } from "@/lib/video/vtt";
import { deleteVideo, extendRetention, markProcessing, onPublished, recordUpload, recordVideoEvent, storedAsset, syncVideo, uploadUsage } from "@/lib/video/store";

/**
 * Video actions. Every one starts by reading the video (or the client) AS THE SIGNED-IN PERSON, so row-level security has
 * the last word on who it is for; only then does the server's own store touch it.
 */
const NOT_FOUND = "That video wasn't found.";

async function me() {
  const user = await requireUser();
  const role = user.profile?.role;
  if (role !== "coach" && role !== "client") throw new UserError("Please finish setting up your account first.");
  return { id: user.id, role, supabase: await supabaseServer() };
}

async function visibleVideo(videoId: string) {
  const ctx = await me();
  const { data } = await ctx.supabase.from("video_messages").select("id, status, kind, media, client_id, coach_id, created_by, duration_s").eq("id", videoId).maybeSingle();
  if (!data) throw new UserError(NOT_FOUND);
  return { ...ctx, video: data };
}

const refresh = () => {
  revalidatePath("/coach", "layout");
  revalidatePath("/client", "layout");
};

/**
 * Step 1 of sending a recording: check who and what, make (or reuse) the draft, and hand back a one-off upload address. The
 * file goes from the browser straight to the video provider; it never passes through this server.
 */
export const beginVideoUpload = jsonAction("beginVideoUpload", beginVideoSchema, async (input) => {
  const ctx = await me();
  const provider = getVideoProvider();
  if (!provider) throw new UserError("Video isn't set up here yet.");

  let videoId = input.video_id;
  let kind: VideoKind;
  let coachId: string;
  let clientId: string;

  if (videoId) {
    const { video } = await visibleVideo(videoId);
    if (video.created_by !== ctx.id || !["draft", "uploading", "failed"].includes(video.status)) throw new UserError("That recording has already been sent.");
    ({ kind, coach_id: coachId, client_id: clientId } = video as { kind: VideoKind; coach_id: string; client_id: string });
  } else if (ctx.role === "coach") {
    if (!input.client_id) throw new UserError("Choose who the video is for.");
    const { data: client } = await ctx.supabase.from("clients").select("id").eq("id", input.client_id).maybeSingle();
    if (!client) throw new UserError("That client wasn't found.");
    kind = "coach_review";
    coachId = ctx.id;
    clientId = client.id;
  } else {
    const { data: client } = await ctx.supabase.from("clients").select("id, coach_id").eq("profile_id", ctx.id).maybeSingle();
    if (!client) throw new UserError("Your account isn't linked to a coach.");
    kind = "client_reply";
    coachId = client.coach_id;
    clientId = client.id;
  }

  const check = checkUpload({ kind, media: input.media, mimeType: input.mime_type, bytes: input.bytes, durationS: input.duration_s }, await uploadUsage(ctx.id, coachId));
  if (!check.ok) throw new UserError(check.reason);

  if (!videoId) {
    const { data, error } = await ctx.supabase
      .from("video_messages")
      .insert({ coach_id: coachId, client_id: clientId, kind, media: input.media, checkin_id: input.checkin_id ?? null, parent_id: input.parent_id ?? null, request_id: input.request_id ?? null, created_by: ctx.id })
      .select("id")
      .single();
    if (error) rethrowDb(error, "That can't be replied to or recorded against.");
    videoId = data.id;
    await recordVideoEvent("video_recorded", ctx.id, clientId, { kind, seconds: Math.round(input.duration_s) });
  }

  const ticket = await provider.createUpload({ videoId, media: input.media, mimeType: input.mime_type, bytes: input.bytes, durationHintS: input.duration_s, corsOrigin: new URL(appUrl()).origin });
  await recordUpload({ videoId, userId: ctx.id, provider: provider.name, uploadId: ticket.uploadId, mimeType: input.mime_type, bytes: input.bytes });
  return { videoId, uploadUrl: ticket.url, chunkBytes: ticket.chunkBytes };
});

/** Step 2: the provider has the whole file. */
export const finishVideoUpload = jsonAction("finishVideoUpload", videoIdSchema, async ({ video_id }) => {
  const { video, id } = await visibleVideo(video_id);
  if (video.created_by !== id) throw new UserError(NOT_FOUND);
  await markProcessing(video_id);
  const status = await syncVideo(video_id);
  refresh();
  return { status: status ?? "processing" };
});

/** Asked by the sender's screen while it waits. Also how things move on when no webhook can reach us (a laptop). */
export const checkVideoStatus = jsonAction("checkVideoStatus", videoIdSchema, async ({ video_id }) => {
  const { video, id } = await visibleVideo(video_id);
  const status = video.created_by === id || video.coach_id === id ? await syncVideo(video_id) : video.status;
  return { status: status ?? video.status };
});

/** Short-lived signed addresses, minted afresh on every ask and only for someone who may watch. */
export const getVideoPlayback = jsonAction("getVideoPlayback", videoIdSchema, async ({ video_id }) => {
  const ctx = await me();
  const playback = await grantPlayback(ctx.supabase, video_id, storedAsset);
  if (!playback) throw new UserError(NOT_FOUND);
  return playback;
});

/** The sender chooses to publish. If the video is still processing, it goes out the moment it is ready. */
export const publishVideo = jsonAction("publishVideo", publishVideoSchema, async ({ video_id, title, note }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.created_by !== id) throw new UserError(NOT_FOUND);
  const words: TablesUpdate<"video_messages"> = { ...(title === undefined ? {} : { title }), ...(note === undefined ? {} : { note }) };

  if (video.status === "published") {
    if (Object.keys(words).length) {
      const { error } = await supabase.from("video_messages").update(words).eq("id", video_id);
      if (error) rethrowDb(error, NOT_FOUND);
    }
    return { status: "published" as const };
  }
  if (video.status === "failed" || video.status === "draft") throw new UserError("That recording didn't finish uploading yet.");

  const ready = video.status === "ready";
  const { error } = await supabase.from("video_messages").update({ ...words, ...(ready ? { status: "published" as const } : { publish_when_ready: true }) }).eq("id", video_id);
  if (error) rethrowDb(error, NOT_FOUND);
  if (ready) await onPublished(video_id);
  // It may have become ready while we were saving the choice.
  const status = ready ? "published" : ((await syncVideo(video_id)) ?? video.status);
  refresh();
  return { status };
});

export const saveVideoDetails = jsonAction("saveVideoDetails", videoDetailsSchema, async ({ video_id, ...fields }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.created_by !== id) throw new UserError(NOT_FOUND);
  const { error } = await supabase.from("video_messages").update(fields).eq("id", video_id);
  if (error) rethrowDb(error, "That can't be changed any more.");
  if (fields.trim_start_s != null || fields.trim_end_s != null) await syncVideo(video_id);
  refresh();
  return { saved: true };
});

/** The sender may delete their own; a coach may delete any video in their account. The provider's copy goes with it. */
export const removeVideo = jsonAction("removeVideo", videoIdSchema, async ({ video_id }) => {
  const { video, id } = await visibleVideo(video_id);
  if (video.created_by !== id && video.coach_id !== id) throw new UserError(NOT_FOUND);
  await deleteVideo(video_id);
  refresh();
  return { deleted: true };
});

/** The chapters the coach made while recording (or edited since). Row-level security allows this for the coach only. */
export const saveVideoChapters = jsonAction("saveVideoChapters", videoChaptersSchema, async ({ video_id, chapters }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.coach_id !== id) throw new UserError(NOT_FOUND);
  const { error: gone } = await supabase.from("video_chapters").delete().eq("video_id", video_id).eq("source", "coach");
  if (gone) rethrowDb(gone, NOT_FOUND);
  if (chapters.length) {
    const { error } = await supabase.from("video_chapters").insert(chapters.map((c) => ({ video_id, start_s: c.start_s, title: c.title, data_ref: c.data_ref, source: "coach" as const })));
    if (error) rethrowDb(error, NOT_FOUND);
  }
  return { saved: chapters.length };
});

/** The coach has read the privacy line shown before their first recording. */
export const acceptVideoConsent = jsonAction("acceptVideoConsent", z.object({}), async () => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("coach_settings").upsert({ coach_id: ctx.coach.id, video_consent_at: new Date().toISOString() }, { onConflict: "coach_id" });
  if (error) throw error;
  return { accepted: true };
});

/**
 * Where someone is up to. Only a viewer's progress is kept (not the sender watching their own), in their own row, which
 * the database only lets grow. The first viewing and the first finish are counted once each.
 */
export const saveWatchProgress = jsonAction("saveWatchProgress", watchProgressSchema, async ({ video_id, position_s, watched_s }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.created_by === id) return { tracked: false };
  const duration = Number(video.duration_s ?? 0);
  const watched = duration ? Math.min(watched_s, duration) : watched_s;
  const { data: before } = await supabase.from("video_views").select("completed").eq("video_id", video_id).eq("viewer_id", id).maybeSingle();
  const completed = Boolean(before?.completed) || isComplete(watched, duration);
  const row = { watched_seconds: watched, completed, last_position_s: position_s };
  const { error } = before
    ? await supabase.from("video_views").update(row).eq("video_id", video_id).eq("viewer_id", id)
    : await supabase.from("video_views").insert({ video_id, viewer_id: id, ...row });
  // Two first saves at once: the other one made the row.
  if (error && error.code !== "23505") rethrowDb(error, NOT_FOUND);
  if (!before && !error) await recordVideoEvent("video_viewed", id, video.client_id);
  if (completed && !before?.completed) await recordVideoEvent("video_completed", id, video.client_id);
  return { tracked: true };
});

export const addVideoComment = jsonAction("addVideoComment", videoCommentSchema, async ({ video_id, t_s, body }) => {
  const { supabase, id, role } = await visibleVideo(video_id);
  const { data, error } = await supabase.from("video_comments").insert({ video_id, author_id: id, author_role: role, t_s, body }).select("id").single();
  if (error) rethrowDb(error, "You can comment once the video is published.");
  refresh();
  return { id: data.id };
});

export const deleteVideoComment = jsonAction("deleteVideoComment", videoCommentIdSchema, async ({ comment_id }) => {
  const { supabase, id } = await me();
  const { error } = await supabase.from("video_comments").delete().eq("id", comment_id).eq("author_id", id);
  if (error) rethrowDb(error, "That comment wasn't found.");
  refresh();
  return { deleted: true };
});

/** The coach corrects what the captions got wrong. Captions are rebuilt from the same lines. */
export const saveTranscript = jsonAction("saveTranscript", transcriptSchema, async ({ video_id, cues }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.coach_id !== id) throw new UserError(NOT_FOUND);
  const text = cuesToText(cues);
  if (!text) throw new UserError("The transcript can't be empty.");
  const { data, error } = await supabase.from("video_transcripts").update({ text: text.slice(0, 60000), vtt: buildVtt(cues).slice(0, 120000) }).eq("video_id", video_id).select("video_id");
  if (error) rethrowDb(error, NOT_FOUND);
  if (!data?.length) throw new UserError("There's no transcript to correct yet.");
  refresh();
  return { saved: true };
});

/** Keep a video for another year. The coach's call; the dates are the server's to set. */
export const keepVideo = jsonAction("keepVideo", videoIdSchema, async ({ video_id }) => {
  const { video, id } = await visibleVideo(video_id);
  if (video.coach_id !== id) throw new UserError(NOT_FOUND);
  await extendRetention(video_id);
  refresh();
  return { kept: true };
});

/** Drafts the title, summary, action items and chapters. Nothing is shown to the client by this. */
export const draftVideoSummary = jsonAction("draftVideoSummary", draftVideoSummarySchema, async ({ video_id, fresh }) => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const out = await summariseVideo(db, ctx.coach.id, video_id, { fresh });
  if (out.status !== "ok") return out;
  await storeDraft(db, video_id, out.draft);
  refresh();
  return { status: "ok" as const };
});

/** Saves the coach's edits. Only `show: true` puts the summary and its chapters in front of the client. */
export const saveVideoSummary = jsonAction("saveVideoSummary", saveVideoSummarySchema, async ({ video_id, title, points, actions, chapters, show }) => {
  const { supabase, id, video } = await visibleVideo(video_id);
  if (video.coach_id !== id) throw new UserError(NOT_FOUND);
  const { data: before } = await supabase.from("video_summaries").select("approved_by_coach").eq("video_id", video_id).maybeSingle();
  if (!before) throw new UserError(NOT_FOUND);
  const { error } = await supabase.from("video_summaries").update({ summary: points, action_items: actions, approved_by_coach: show }).eq("video_id", video_id);
  if (error) rethrowDb(error, NOT_FOUND);
  if (title) {
    const { error: renamed } = await supabase.from("video_messages").update({ title }).eq("id", video_id);
    if (renamed) rethrowDb(renamed, NOT_FOUND);
  }
  // Drafted chapters the coach kept are renamed and follow the summary; the others are removed.
  const kept = new Map(chapters.map((c) => [c.id, c.title]));
  const { data: drafts } = await supabase.from("video_chapters").select("id").eq("video_id", video_id).eq("source", "ai");
  for (const chapter of drafts ?? []) {
    const named = kept.get(chapter.id);
    const { error: changed } = named === undefined ? await supabase.from("video_chapters").delete().eq("id", chapter.id) : await supabase.from("video_chapters").update({ title: named, approved: show }).eq("id", chapter.id);
    if (changed) rethrowDb(changed, NOT_FOUND);
  }
  if (show && !before.approved_by_coach) await recordVideoEvent("summary_approved", id, video.client_id);
  refresh();
  return { shown: show };
});
