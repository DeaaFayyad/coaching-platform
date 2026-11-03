"use client";

import { MEDIA_LIMITS } from "@/lib/config";
import { ImageError, reencodeImage } from "@/lib/images/reencode";
import { checkMedia, type MediaKind } from "./rules";

/** Browser-only: get a file ready to upload. Photos are re-drawn (which drops location and device details) and shrunk; videos are checked. */

export interface PreparedMedia {
  kind: MediaKind;
  blob: Blob;
  mime: string;
  bytes: number;
  durationSeconds: number | null;
  thumb: Blob | null;
}

export type Prepared = { ok: true; media: PreparedMedia } | { ok: false; reason: string };

const asFile = (blob: Blob, type = "image/jpeg") => new File([blob], "image.jpg", { type });

/** Length of a video, and a small picture from near its start to use as its thumbnail. Either may come back null. */
export async function readVideo(file: Blob): Promise<{ durationSeconds: number | null; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    const loaded = await new Promise<boolean>((resolve) => {
      video.onloadedmetadata = () => resolve(true);
      video.onerror = () => resolve(false);
      setTimeout(() => resolve(false), 8000);
    });
    if (!loaded) return { durationSeconds: null, poster: null };
    const durationSeconds = Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null;
    let poster: Blob | null = null;
    try {
      video.currentTime = Math.min(0.5, (durationSeconds ?? 1) / 2);
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        setTimeout(resolve, 3000);
      });
      const scale = Math.min(1, MEDIA_LIMITS.thumbMaxPx / Math.max(video.videoWidth, video.videoHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.7));
    } catch {
      poster = null;
    }
    return { durationSeconds, poster };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareMedia(file: File): Promise<Prepared> {
  const first = checkMedia({ type: file.type || "", size: file.size });
  if (!first.ok) return { ok: false, reason: first.reason };

  if (first.kind === "photo") {
    try {
      const blob = await reencodeImage(file, 0.85, MEDIA_LIMITS.photoMaxPx);
      if (blob.size > MEDIA_LIMITS.maxPhotoBytes) return { ok: false, reason: "That photo is still too big after shrinking it. Try a smaller one." };
      const thumb = await reencodeImage(asFile(blob), 0.7, MEDIA_LIMITS.thumbMaxPx).catch(() => null);
      return { ok: true, media: { kind: "photo", blob, mime: "image/jpeg", bytes: blob.size, durationSeconds: null, thumb } };
    } catch (e) {
      return { ok: false, reason: e instanceof ImageError ? e.message : "We couldn't process that photo." };
    }
  }

  const { durationSeconds, poster } = await readVideo(file);
  const checked = checkMedia({ type: file.type, size: file.size }, durationSeconds);
  if (!checked.ok) return { ok: false, reason: checked.reason };
  return { ok: true, media: { kind: "video", blob: file, mime: file.type, bytes: file.size, durationSeconds, thumb: poster } };
}
