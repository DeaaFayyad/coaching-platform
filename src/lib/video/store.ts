import "server-only";
import { VIDEO_LIMITS } from "@/lib/config";
import type { TablesUpdate } from "@/lib/db/types";
import { appName, appUrl } from "@/lib/env";
import { logoPublicUrl } from "@/lib/brand/logo";
import { log } from "@/lib/logger";
import { notify } from "@/lib/notifications/content";
import { getEmailProvider } from "@/lib/notifications/email";
import { createNotification } from "@/lib/notifications/service";
import { videoEmail } from "@/lib/notifications/templates";
import { createAdminClient } from "@/lib/supabase/admin";
import { estimateTranscriptionUsd, estimateVideoCostUsd } from "./cost";
import { chapterAfterTrim } from "./recorder/chapters";
import { providerFor } from "./provider";
import { keptUntil, retentionStep } from "./retention";
import type { VideoKind, VideoStatus, UploadUsage } from "./rules";
import { nextStep } from "./state";
import { getSpeechToText } from "./stt";
import type { AssetRef, ProviderAsset, VideoProvider, WebhookEvent } from "./types";
import { buildVtt, cuesToText, parseVtt } from "./vtt";

/**
 * The server's side of a video: the things no signed-in person may do directly (D-222). Every caller that acts for a person
 * checks first, with that person's own client, that the video is theirs to act on; webhooks arrive here already verified.
 */
const admin = () => createAdminClient();
const month = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

export interface StoredAsset {
  provider: VideoProvider;
  ref: AssetRef;
  textTrackId: string | null;
}

/** The provider and its ids for a video, or null when it has none yet. */
export async function storedAsset(videoId: string): Promise<StoredAsset | null> {
  const db = admin();
  const [{ data: row }, { data: video }] = await Promise.all([
    db.from("video_assets").select("provider, asset_id, playback_id, text_track_id").eq("video_id", videoId).maybeSingle(),
    db.from("video_messages").select("media").eq("id", videoId).maybeSingle(),
  ]);
  const provider = row ? providerFor(row.provider) : null;
  if (!provider || !row?.asset_id || !row.playback_id) return null;
  return { provider, ref: { assetId: row.asset_id, playbackId: row.playback_id, media: video?.media === "audio" ? "audio" : "video" }, textTrackId: row.text_track_id };
}

/** Upload addresses this person has asked for lately, and the minutes the coach's account has used this month. */
export async function uploadUsage(userId: string, coachId: string, now: Date = new Date()): Promise<UploadUsage> {
  const db = admin();
  const since = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const grants = (ms: number) => db.from("video_upload_grants").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", since(ms));
  const [hour, day, minutes] = await Promise.all([
    grants(3600_000),
    grants(86_400_000),
    db.from("video_cost_log").select("minutes").eq("coach_id", coachId).eq("kind", "processing").gte("created_at", month(now)).limit(2000),
  ]);
  return { uploadsLastHour: hour.count ?? 0, uploadsLastDay: day.count ?? 0, minutesThisMonth: (minutes.data ?? []).reduce((n, r) => n + Number(r.minutes), 0) };
}

/** Records the provider's ticket against a video the caller has just been checked for, and moves it to "uploading". */
export async function recordUpload(input: { videoId: string; userId: string; provider: "mux" | "mock"; uploadId: string; mimeType: string; bytes: number }): Promise<void> {
  const db = admin();
  // A retry replaces the earlier ticket; whatever the old one made is queued for deletion by the database.
  const { error: gone } = await db.from("video_assets").delete().eq("video_id", input.videoId);
  if (gone) throw gone;
  const { error } = await db.from("video_assets").insert({ video_id: input.videoId, provider: input.provider, upload_id: input.uploadId });
  if (error) throw error;
  const { error: updated } = await db.from("video_messages").update({ status: "uploading", mime_type: input.mimeType, bytes: input.bytes, error_code: null }).eq("id", input.videoId);
  if (updated) throw updated;
  await db.from("video_upload_grants").insert({ user_id: input.userId, video_id: input.videoId });
}

/** The browser says every byte arrived: it is the provider's turn now. */
export async function markProcessing(videoId: string): Promise<void> {
  await admin().from("video_messages").update({ status: "processing" }).eq("id", videoId).eq("status", "uploading");
}

/** Our own usage events, written for someone (there may be nobody signed in: a webhook). Best effort. */
export async function recordVideoEvent(name: "video_recorded" | "video_published" | "video_reply_sent" | "transcript_ready" | "video_viewed" | "video_completed" | "summary_approved", userId: string, clientId: string, props: Record<string, string | number | boolean> = {}): Promise<void> {
  await admin().from("analytics_events").insert({ user_id: userId, client_id: clientId, name, props }).then(undefined, () => undefined);
}

/** Tells the other person, once, that a video is there for them. Only ever follows the sender choosing to publish. */
export async function onPublished(videoId: string): Promise<void> {
  const db = admin();
  const { data: video } = await db.from("video_messages").select("id, kind, media, coach_id, client_id, created_by").eq("id", videoId).maybeSingle();
  if (!video) return;
  await db.from("video_messages").update({ retention_until: keptUntil(new Date()).toISOString(), publish_when_ready: false }).eq("id", videoId);
  const reply = video.kind === "client_reply";
  await recordVideoEvent(reply ? "video_reply_sent" : "video_published", video.created_by, video.client_id);

  const [{ data: client }, { data: coach }] = await Promise.all([
    db.from("clients").select("full_name, profile_id").eq("id", video.client_id).maybeSingle(),
    db.from("coaches").select("business_name, brand_colour, logo_path").eq("id", video.coach_id).maybeSingle(),
  ]);
  const recipient = reply ? video.coach_id : (client?.profile_id ?? null);
  if (!recipient || !client) return;
  const content = reply ? notify.videoReply(client.full_name, video.media === "audio" ? "audio" : "video", videoId) : notify.videoReview(videoId);
  await createNotification(recipient, content, { video_id: videoId });

  try {
    const { data: person } = await db.from("profiles").select("email, full_name").eq("id", recipient).maybeSingle();
    if (!person?.email) return;
    await getEmailProvider().send(
      videoEmail({
        to: person.email,
        appName: appName(),
        firstName: person.full_name.split(/\s+/)[0] || "there",
        headline: content.title,
        link: `${appUrl()}${content.link}`,
        brand: reply || !coach ? undefined : { colour: coach.brand_colour, name: coach.business_name, logoUrl: logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, coach.logo_path) },
      }),
    );
  } catch (e) {
    log.error("video.email_failed", { code: (e as { code?: string })?.code ?? "unknown" });
  }
}

/** How long to wait for the provider's captions to appear before asking the transcription service instead. */
const CAPTION_WAIT_MS = 10 * 60 * 1000;

interface CaptionVideo {
  id: string;
  coach_id: string;
  client_id: string;
  media: string;
}

const putTranscript = (videoId: string, row: TablesUpdate<"video_transcripts">) => admin().from("video_transcripts").upsert({ video_id: videoId, ...row }, { onConflict: "video_id" });

async function saveTranscriptText(video: CaptionVideo, vtt: string, language: string, source: "provider" | "stt"): Promise<boolean> {
  const cues = parseVtt(vtt);
  if (cues.length === 0) return false;
  await putTranscript(video.id, { status: "ready", source, language, vtt: buildVtt(cues), text: cuesToText(cues).slice(0, 60000) });
  await recordVideoEvent("transcript_ready", video.coach_id, video.client_id);
  return true;
}

/**
 * Saves the captions the first time they are there: the provider's, or else the transcription service's. A transcript the coach
 * has corrected is never overwritten. Never throws for a transcription problem: the video plays without words.
 */
async function pullCaptions(video: CaptionVideo, provider: VideoProvider, asset: ProviderAsset, sttJob: string | null): Promise<void> {
  const { data: existing } = await admin().from("video_transcripts").select("status, created_at").eq("video_id", video.id).maybeSingle();
  if (existing && existing.status !== "pending") return;
  const track = asset.textTrack;
  const ref = asset.playbackId ? { assetId: asset.assetId, playbackId: asset.playbackId, media: video.media === "audio" ? ("audio" as const) : ("video" as const) } : null;
  if (!sttJob) {
    if (track?.status === "ready" && ref) {
      const vtt = await provider.getCaptions(ref, track.id);
      if (vtt) await saveTranscriptText(video, vtt, track.language, "provider");
      return;
    }
    // Captions may still be on their way; for a voice note with no track there is nothing to wait for.
    const waiting = track ? track.status !== "errored" : video.media !== "audio" && (!existing || Date.now() - Date.parse(existing.created_at) < CAPTION_WAIT_MS);
    if (waiting || !ref) {
      if (!existing) await putTranscript(video.id, { status: "pending" });
      return;
    }
  }
  await transcribe(video, provider, ref, sttJob, Boolean(existing));
}

async function transcribe(video: CaptionVideo, provider: VideoProvider, ref: AssetRef | null, sttJob: string | null, started: boolean): Promise<void> {
  const db = admin();
  const stt = getSpeechToText();
  if (!stt) return void (await putTranscript(video.id, { status: "unavailable" }));
  if (!started) await putTranscript(video.id, { status: "pending" });
  try {
    let job = sttJob;
    if (!job) {
      // The provider may need a moment to prepare a file the service can fetch; ask again next time.
      const file = ref ? await provider.createDownload(ref, 3600) : null;
      if (!file) return;
      if (stt.name !== "mock" && !file.url.startsWith("https://")) return void (await putTranscript(video.id, { status: "unavailable" }));
      const { jobId } = await stt.start(file.url);
      const { data: kept } = await db.from("video_assets").update({ stt_job: jobId }).eq("video_id", video.id).is("stt_job", null).select("video_id");
      // Someone else started one at the same moment: keep theirs.
      if (!kept?.length) return void (await stt.remove(jobId));
      job = jobId;
    }
    const result = await stt.poll(job);
    if (result.status === "pending") return;
    if (result.status === "ready" && (await saveTranscriptText(video, result.vtt, result.language, "stt"))) {
      const { data } = await db.from("video_messages").select("duration_s").eq("id", video.id).maybeSingle();
      const seconds = Number(data?.duration_s ?? 0);
      if (stt.name === "assemblyai") {
        const { error } = await db.from("video_cost_log").insert({ coach_id: video.coach_id, video_id: video.id, provider: provider.name, kind: "transcription", minutes: Math.round((seconds / 60) * 100) / 100, est_cost_usd: estimateTranscriptionUsd(seconds) });
        if (error && error.code !== "23505") log.warn("video.cost_log_failed", { code: error.code ?? "unknown" });
      }
    } else await putTranscript(video.id, { status: "failed" });
    // No copy of what was said stays with the service.
    await stt.remove(job);
    await db.from("video_assets").update({ stt_job: null }).eq("video_id", video.id);
  } catch (e) {
    log.warn("video.transcription_failed", { code: (e as { code?: string })?.code ?? "unknown" });
  }
}

/**
 * Reads the provider's view of one video and brings ours up to date. Called by webhooks, by the sender's screen while it waits,
 * and by the daily job; safe to call any number of times.
 */
export async function syncVideo(videoId: string): Promise<VideoStatus | null> {
  const db = admin();
  const [{ data: video }, { data: row }] = await Promise.all([
    db.from("video_messages").select("id, kind, media, status, coach_id, client_id, publish_when_ready, trim_start_s, trim_end_s").eq("id", videoId).maybeSingle(),
    db.from("video_assets").select("provider, upload_id, asset_id, stt_job").eq("video_id", videoId).maybeSingle(),
  ]);
  if (!video) return null;
  const status = video.status as VideoStatus;
  const provider = row ? providerFor(row.provider) : null;
  if (!row || !provider || status === "deleted" || status === "failed") return status;

  let assetId = row.asset_id;
  if (!assetId && row.upload_id) {
    assetId = await provider.assetIdForUpload(row.upload_id);
    if (assetId) await db.from("video_assets").update({ asset_id: assetId }).eq("video_id", videoId).is("asset_id", null);
  }
  if (!assetId) return status;
  const asset = await provider.getAsset(assetId);
  if (asset?.playbackId) await db.from("video_assets").update({ playback_id: asset.playbackId, text_track_id: asset.textTrack?.id ?? null }).eq("video_id", videoId);

  const step = nextStep({ status, kind: video.kind as VideoKind, publishWhenReady: video.publish_when_ready, trimStartS: video.trim_start_s, trimEndS: video.trim_end_s }, asset);
  if (step.do === "trim") return trim(videoId, provider, assetId, video, step);

  let now: VideoStatus = status;
  if (step.do === "set") {
    // Only the call that actually moves it does what follows, so a webhook and a poll arriving together notify once.
    const { data: moved } = await db
      .from("video_messages")
      .update({ status: step.status, ...(step.durationS == null ? {} : { duration_s: step.durationS }), ...(step.errorCode ? { error_code: step.errorCode } : {}) })
      .eq("id", videoId)
      .eq("status", status)
      .select("id");
    if (moved?.length) {
      now = step.status;
      if (step.status === "published") await onPublished(videoId);
      if (step.errorCode === "too_long") await db.from("video_assets").delete().eq("video_id", videoId);
    }
  }

  if (asset?.status === "ready" && (now === "ready" || now === "published")) {
    if (asset.durationS !== null) {
      // One processing line per video (a unique index), however many times we get here.
      const { error } = await db.from("video_cost_log").insert({ coach_id: video.coach_id, video_id: videoId, provider: provider.name, kind: "processing", minutes: Math.round((asset.durationS / 60) * 100) / 100, est_cost_usd: estimateVideoCostUsd(provider.name, asset.durationS) });
      if (error && error.code !== "23505") log.warn("video.cost_log_failed", { code: error.code ?? "unknown" });
    }
    await pullCaptions(video, provider, asset, row.stt_job);
  }
  return now;
}

async function moveChapters(videoId: string, range: { startS: number; endS: number | null }): Promise<void> {
  const db = admin();
  const { data } = await db.from("video_chapters").select("id, start_s").eq("video_id", videoId).order("start_s").limit(100);
  const chapters = data ?? [];
  // Of the chapters that began in the part cut from the front, only the last still describes the new opening.
  const opening = chapters.filter((c) => Number(c.start_s) <= range.startS).at(-1)?.id;
  for (const chapter of chapters) {
    const cutFromFront = Number(chapter.start_s) <= range.startS && chapter.id !== opening;
    const start = cutFromFront ? null : chapterAfterTrim(Number(chapter.start_s), range);
    if (start === null) await db.from("video_chapters").delete().eq("id", chapter.id);
    else await db.from("video_chapters").update({ start_s: start }).eq("id", chapter.id);
  }
}

/** Cuts the recording by making a new, shorter asset. The database queues the original for deletion when the id changes. */
async function trim(videoId: string, provider: VideoProvider, assetId: string, video: { trim_start_s: number | null; trim_end_s: number | null }, range: { startS: number; endS: number | null }): Promise<VideoStatus> {
  const db = admin();
  // Taking the points off the row first means only one caller makes the cut.
  let claim = db.from("video_messages").update({ trim_start_s: null, trim_end_s: null, status: "processing" }).eq("id", videoId);
  claim = video.trim_start_s === null ? claim.is("trim_start_s", null) : claim.eq("trim_start_s", video.trim_start_s);
  claim = video.trim_end_s === null ? claim.is("trim_end_s", null) : claim.eq("trim_end_s", video.trim_end_s);
  const { data: won } = await claim.select("id");
  if (!won?.length) return "processing";
  try {
    const next = await provider.clipAsset(assetId, range);
    const { error } = await db.from("video_assets").update({ asset_id: next.assetId, playback_id: null, text_track_id: null, stt_job: null }).eq("video_id", videoId);
    if (error) throw error;
    // The old captions describe the uncut recording, and chapters have to move with the cut.
    await db.from("video_transcripts").delete().eq("video_id", videoId);
    await moveChapters(videoId, range);
  } catch (e) {
    await db.from("video_messages").update({ trim_start_s: video.trim_start_s, trim_end_s: video.trim_end_s }).eq("id", videoId);
    throw e;
  }
  return "processing";
}

/** A verified webhook says something changed: find which video and read its state from the provider. Unknown ids are ignored. */
export async function applyWebhookEvent(event: WebhookEvent): Promise<void> {
  const db = admin();
  const find = async (column: "asset_id" | "upload_id", value: string | null) => (value ? (await db.from("video_assets").select("video_id, asset_id").eq(column, value).maybeSingle()).data : null);
  const row = (await find("asset_id", event.assetId)) ?? (await find("upload_id", event.uploadId));
  if (!row) return;
  if (!row.asset_id && event.assetId) await db.from("video_assets").update({ asset_id: event.assetId }).eq("video_id", row.video_id).is("asset_id", null);
  await syncVideo(row.video_id);
}

/** Provider copies still to remove. Runs straight after a delete, and again from the daily job for any that failed. */
export async function processVideoDeletions(limit = 50): Promise<{ done: number; failed: number }> {
  const db = admin();
  // Rows for a provider that is switched off right now stay queued, and are left out here so they never fill the batch.
  const usable = ["mux", "mock"].filter((name) => providerFor(name));
  if (usable.length === 0) return { done: 0, failed: 0 };
  const { data } = await db.from("video_deletions").select("id, provider, upload_id, asset_id, attempts").is("done_at", null).in("provider", usable).order("created_at").limit(limit);
  let done = 0;
  let failed = 0;
  for (const row of data ?? []) {
    const provider = providerFor(row.provider);
    if (!provider) continue;
    try {
      const assetId = row.asset_id ?? (row.upload_id ? await provider.assetIdForUpload(row.upload_id) : null);
      if (row.upload_id) await provider.cancelUpload(row.upload_id);
      if (assetId) await provider.deleteAsset(assetId);
      await db.from("video_deletions").update({ done_at: new Date().toISOString() }).eq("id", row.id);
      done++;
    } catch (e) {
      await db.from("video_deletions").update({ attempts: row.attempts + 1 }).eq("id", row.id);
      log.warn("video.delete_failed", { code: (e as { code?: string })?.code ?? "unknown" });
      failed++;
    }
  }
  return { done, failed };
}

/**
 * Deletes a video's content and the provider's copy, keeping a blank marker (so used minutes still count). The caller has
 * checked that this person may delete it.
 */
export async function deleteVideo(videoId: string): Promise<void> {
  const db = admin();
  for (const table of ["video_transcripts", "video_chapters", "video_summaries", "video_comments", "video_views", "video_assets"] as const) {
    const { error } = await db.from(table).delete().eq("video_id", videoId);
    if (error) throw error;
  }
  // The drafted notes were made from what was said, so they go too.
  await db.from("ai_insights").delete().eq("subject_key", `video:${videoId}`);
  const { error } = await db.from("video_messages").update({ status: "deleted", title: "", note: "", publish_when_ready: false, trim_start_s: null, trim_end_s: null, mime_type: null, bytes: null }).eq("id", videoId);
  if (error) throw error;
  await processVideoDeletions(10);
}

/** The coach chooses to keep one longer. The caller has checked it is theirs. */
export async function extendRetention(videoId: string): Promise<void> {
  const { error } = await admin().from("video_messages").update({ retention_until: keptUntil(new Date()).toISOString(), retention_notice_at: null }).eq("id", videoId).neq("status", "deleted");
  if (error) throw error;
}

export interface VideoMaintenance {
  videosSynced: number;
  videoNotices: number;
  videosExpired: number;
  videoDeletionsFailed: number;
}

/**
 * The daily tidy: move on anything that is waiting (a webhook that never came, a transcript still being written), give notice
 * and remove videos past their keeping time, and retry provider deletions.
 */
export async function videoMaintenance(now: Date = new Date()): Promise<VideoMaintenance> {
  const db = admin();
  const done: VideoMaintenance = { videosSynced: 0, videoNotices: 0, videosExpired: 0, videoDeletionsFailed: 0 };
  const [waiting, wordless] = await Promise.all([
    db.from("video_messages").select("id").in("status", ["uploading", "processing"]).limit(100),
    db.from("video_transcripts").select("video_id").eq("status", "pending").limit(100),
  ]);
  for (const id of new Set([...(waiting.data ?? []).map((v) => v.id), ...(wordless.data ?? []).map((t) => t.video_id)])) {
    // One that the provider can't be asked about today doesn't hold up the others.
    await syncVideo(id).then(() => done.videosSynced++, (e) => log.warn("video.sync_failed", { code: (e as { code?: string })?.code ?? "unknown" }));
  }

  const soon = new Date(now.getTime() + VIDEO_LIMITS.retentionNoticeDays * 86_400_000).toISOString();
  const { data: ageing } = await db.from("video_messages").select("id, coach_id, retention_until, retention_notice_at").neq("status", "deleted").lte("retention_until", soon).order("retention_until").limit(200);
  for (const video of ageing ?? []) {
    const step = retentionStep({ retentionUntil: video.retention_until, noticeAt: video.retention_notice_at }, now);
    if (step === "notice") {
      await db.from("video_messages").update({ retention_notice_at: now.toISOString() }).eq("id", video.id);
      await createNotification(video.coach_id, notify.videoExpiring(video.id), { video_id: video.id });
      done.videoNotices++;
    } else if (step === "delete") {
      await deleteVideo(video.id);
      done.videosExpired++;
    }
  }
  done.videoDeletionsFailed = (await processVideoDeletions(100)).failed;
  return done;
}
