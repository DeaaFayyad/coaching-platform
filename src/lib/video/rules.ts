import { VIDEO_LIMITS } from "@/lib/config";
import { plural } from "@/lib/format/plural";

/** What may be uploaded. Pure, so the recorder and the server refuse the same things in the same words. */
export type VideoKind = "coach_review" | "client_reply" | "live_call";
export type VideoStatus = "draft" | "recording" | "uploading" | "processing" | "ready" | "published" | "failed" | "deleted";

const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const AUDIO_TYPES = ["audio/mp4", "audio/webm", "audio/ogg", "audio/mpeg"];

/** "video/webm;codecs=vp9,opus" -> "video/webm" */
export const baseType = (mime: string): string => mime.split(";")[0].trim().toLowerCase();

export const maxSeconds = (kind: VideoKind): number => (kind === "client_reply" ? VIDEO_LIMITS.maxReplySeconds : VIDEO_LIMITS.maxCoachSeconds);

export interface UploadRequest {
  kind: VideoKind;
  media: "video" | "audio";
  mimeType: string;
  bytes: number;
  durationS: number;
}

export interface UploadUsage {
  uploadsLastHour: number;
  uploadsLastDay: number;
  /** Recorded minutes already used this month on the coach's account. */
  minutesThisMonth: number;
}

export type UploadCheck = { ok: true } | { ok: false; reason: string };

const no = (reason: string): UploadCheck => ({ ok: false, reason });

export function checkUpload(request: UploadRequest, usage: UploadUsage): UploadCheck {
  const type = baseType(request.mimeType);
  if (!(request.media === "audio" ? AUDIO_TYPES : VIDEO_TYPES).includes(type)) return no("That kind of recording isn't supported.");
  if (!(request.bytes > 0)) return no("That recording is empty.");
  if (request.bytes > VIDEO_LIMITS.maxBytes) return no("That recording is too large to upload.");
  const limit = maxSeconds(request.kind);
  if (!(request.durationS > 0)) return no("That recording is empty.");
  if (request.durationS > limit + VIDEO_LIMITS.graceSeconds) return no(`Keep it under ${plural(Math.round(limit / 60), "minute")}.`);
  if (usage.uploadsLastHour >= VIDEO_LIMITS.uploadsPerHour) return no("That's a lot of uploads in an hour. Please try again a bit later.");
  if (usage.uploadsLastDay >= VIDEO_LIMITS.uploadsPerDay) return no("That's today's upload limit. Please try again tomorrow.");
  if (usage.minutesThisMonth + request.durationS / 60 > VIDEO_LIMITS.monthlyMinutesPerCoach) {
    return no(request.kind === "client_reply" ? "Your coach's video minutes are used up for this month. You can still send a message." : "This month's video minutes are used up.");
  }
  return { ok: true };
}
