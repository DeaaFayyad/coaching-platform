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
import { estimateVideoCostUsd } from "./cost";
import { chapterAfterTrim } from "./recorder/chapters";
import { providerFor } from "./provider";
import type { VideoKind, VideoStatus, UploadUsage } from "./rules";
import { nextStep } from "./state";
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
export async function recordVideoEvent(name: "video_recorded" | "video_published" | "video_reply_sent" | "transcript_ready" | "video_viewed" | "video_completed", userId: string, clientId: string, props: Record<string, string | number | boolean> = {}): Promise<void> {
  await admin().from("analytics_events").insert({ user_id: userId, client_id: clientId, name, props }).then(undefined, () => undefined);
}

/** Tells the other person, once, that a video is there for them. Only ever follows the sender choosing to publish. */
export async function onPublished(videoId: string): Promise<void> {
  const db = admin();
  const { data: video } = await db.from("video_messages").select("id, kind, media, coach_id, client_id, created_by").eq("id", videoId).maybeSingle();
  if (!video) return;
  const until = new Date();
  until.setUTCMonth(until.getUTCMonth() + VIDEO_LIMITS.retentionMonths);
  await db.from("video_messages").update({ retention_until: until.toISOString(), publish_when_ready: false }).eq("id", videoId);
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

/** Saves the provider's captions the first time they are there. A transcript the coach has corrected is never overwritten. */
async function pullCaptions(video: { id: string; coach_id: string; client_id: string; media: string }, provider: VideoProvider, asset: ProviderAsset): Promise<void> {
  const db = admin();
  const { data: existing } = await db.from("video_transcripts").select("status").eq("video_id", video.id).maybeSingle();
  if (existing?.status === "ready") return;
  const put = (row: TablesUpdate<"video_transcripts">) => db.from("video_transcripts").upsert({ video_id: video.id, ...row }, { onConflict: "video_id" });
  const track = asset.textTrack;
  if (track?.status === "errored") return void (await put({ status: "failed" }));
  if (!track || track.status !== "ready" || !asset.playbackId) {
    if (!existing) await put({ status: "pending" });
    return;
  }
  const vtt = await provider.getCaptions({ assetId: asset.assetId, playbackId: asset.playbackId, media: video.media === "audio" ? "audio" : "video" }, track.id);
  const cues = vtt ? parseVtt(vtt) : [];
  if (cues.length === 0) return;
  await put({ status: "ready", source: "provider", language: track.language, vtt: buildVtt(cues), text: cuesToText(cues).slice(0, 60000) });
  await recordVideoEvent("transcript_ready", video.coach_id, video.client_id);
}

/**
 * Reads the provider's view of one video and brings ours up to date. Called by webhooks, by the sender's screen while it waits,
 * and by the daily job; safe to call any number of times.
 */
export async function syncVideo(videoId: string): Promise<VideoStatus | null> {
  const db = admin();
  const [{ data: video }, { data: row }] = await Promise.all([
    db.from("video_messages").select("id, kind, media, status, coach_id, client_id, publish_when_ready, trim_start_s, trim_end_s").eq("id", videoId).maybeSingle(),
    db.from("video_assets").select("provider, upload_id, asset_id").eq("video_id", videoId).maybeSingle(),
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
    await pullCaptions(video, provider, asset);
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
    const { error } = await db.from("video_assets").update({ asset_id: next.assetId, playback_id: null, text_track_id: null }).eq("video_id", videoId);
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
  const { data } = await db.from("video_deletions").select("id, provider, upload_id, asset_id, attempts").is("done_at", null).order("created_at").limit(limit);
  let done = 0;
  let failed = 0;
  for (const row of data ?? []) {
    const provider = providerFor(row.provider);
    if (!provider) continue; // keys for that provider are not set right now: leave it queued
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
  const { error } = await db.from("video_messages").update({ status: "deleted", title: "", note: "", publish_when_ready: false, trim_start_s: null, trim_end_s: null, mime_type: null, bytes: null }).eq("id", videoId);
  if (error) throw error;
  await processVideoDeletions(10);
}
