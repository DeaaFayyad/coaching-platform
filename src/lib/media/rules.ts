import { MEDIA_LIMITS } from "@/lib/config";

/** What a file may be, and where it lives. Pure; shared by the browser (before it uploads) and the server (before it signs). */

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export type MediaKind = "photo" | "video";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
export const extFor = (mime: string): string | null => EXT[mime] ?? null;

export const kindOf = (mime: string): MediaKind | null => ((PHOTO_TYPES as readonly string[]).includes(mime) ? "photo" : (VIDEO_TYPES as readonly string[]).includes(mime) ? "video" : null);

export type MediaCheck = { ok: true; kind: MediaKind } | { ok: false; reason: string };

const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

/**
 * Is this file allowed? `durationSeconds` is read from the video in the browser; the server cannot see it before the file arrives,
 * so a client that skips this check is stopped by the storage bucket's own size and type limits instead.
 */
export function checkMedia(file: { type: string; size: number }, durationSeconds?: number | null): MediaCheck {
  const kind = kindOf(file.type);
  if (!kind) return { ok: false, reason: "That kind of file isn't supported. Use a photo (JPEG, PNG, WebP) or a video (MP4, MOV, WebM)." };
  if (file.size <= 0) return { ok: false, reason: "That file is empty." };
  if (kind === "photo" && file.size > MEDIA_LIMITS.maxPhotoInputBytes) return { ok: false, reason: `That photo is too big (the limit is ${mb(MEDIA_LIMITS.maxPhotoInputBytes)}).` };
  if (kind === "video") {
    if (file.size > MEDIA_LIMITS.maxVideoBytes) return { ok: false, reason: `That video is too big (the limit is ${mb(MEDIA_LIMITS.maxVideoBytes)}). Try a shorter clip.` };
    if (durationSeconds != null && durationSeconds > MEDIA_LIMITS.maxVideoSeconds) return { ok: false, reason: `That video is too long (the limit is ${MEDIA_LIMITS.maxVideoSeconds} seconds).` };
  }
  return { ok: true, kind };
}

/** `<client>/<session>/<media>.<ext>`: the first folder is the client, which is what the storage policy checks. */
export function mediaPath(clientId: string, sessionId: string, mediaId: string, mime: string): string | null {
  const ext = extFor(mime);
  return ext ? `${clientId}/${sessionId}/${mediaId}.${ext}` : null;
}
export const thumbPath = (clientId: string, sessionId: string, mediaId: string) => `${clientId}/${sessionId}/${mediaId}-thumb.jpg`;

/** A path that belongs to this client, in the shape we make (so one client can never be handed a path in another's folder). */
export function isMediaPathFor(clientId: string, sessionId: string, path: string): boolean {
  return new RegExp(`^${clientId}/${sessionId}/[0-9a-f-]{36}(?:-thumb)?\\.(?:jpg|png|webp|mp4|mov|webm)$`, "i").test(path);
}

export const SESSION_MEDIA_BUCKET = "session-media";

/** Request answers live in their own private bucket: `<client>/<request>/<submission>.<ext>`. Same rule: the first folder is the client. */
export const REQUEST_MEDIA_BUCKET = "request-media";
export function requestMediaPath(clientId: string, requestId: string, submissionId: string, mime: string): string | null {
  const ext = extFor(mime);
  return ext ? `${clientId}/${requestId}/${submissionId}.${ext}` : null;
}
export const requestThumbPath = (clientId: string, requestId: string, submissionId: string) => `${clientId}/${requestId}/${submissionId}-thumb.jpg`;
export const isRequestMediaPathFor = (clientId: string, requestId: string, path: string): boolean => isMediaPathFor(clientId, requestId, path);
