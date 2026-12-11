import { VIDEO_LIMITS } from "@/lib/config";
import { maxSeconds, type VideoKind, type VideoStatus } from "./rules";
import type { ProviderAsset } from "./types";

/** The part of a video that decides what happens next. */
export interface VideoState {
  status: VideoStatus;
  kind: VideoKind;
  publishWhenReady: boolean;
  trimStartS: number | null;
  trimEndS: number | null;
}

export type Step =
  | { do: "nothing" }
  | { do: "set"; status: VideoStatus; durationS?: number | null; errorCode?: string }
  | { do: "trim"; startS: number; endS: number | null };

const SLACK = 0.5; // a trim of less than half a second is not worth making a new file for

/** The trim that still needs applying, if the points actually cut something off. */
export function pendingTrim(video: Pick<VideoState, "trimStartS" | "trimEndS">, durationS: number | null): { startS: number; endS: number | null } | null {
  const startS = Math.max(0, video.trimStartS ?? 0);
  const endS = video.trimEndS !== null && (durationS === null || video.trimEndS < durationS - SLACK) ? video.trimEndS : null;
  if (startS <= SLACK && endS === null) return null;
  if ((endS ?? durationS ?? Infinity) - startS < 1) return null; // nothing would be left
  return { startS, endS };
}

/**
 * Given what the provider says about a video, what should change here. Pure: the same answer for a webhook, a poll or a retry,
 * and running it twice changes nothing the second time.
 */
export function nextStep(video: VideoState, asset: ProviderAsset | null): Step {
  if (!["uploading", "processing", "ready", "published"].includes(video.status) || !asset) return { do: "nothing" };
  const unfinished = video.status === "uploading" || video.status === "processing";
  if (asset.status === "errored") return unfinished ? { do: "set", status: "failed", errorCode: "processing_failed" } : { do: "nothing" };
  if (asset.status === "preparing") return video.status === "uploading" ? { do: "set", status: "processing" } : { do: "nothing" };

  if (video.status !== "published") {
    const trim = pendingTrim(video, asset.durationS);
    if (trim) return { do: "trim", ...trim };
  }
  if (!unfinished) return video.status === "ready" && video.publishWhenReady ? { do: "set", status: "published", durationS: asset.durationS } : { do: "nothing" };
  // The browser says how long a recording is; the provider measures it.
  if (asset.durationS !== null && asset.durationS > maxSeconds(video.kind) + VIDEO_LIMITS.graceSeconds) return { do: "set", status: "failed", errorCode: "too_long" };
  return { do: "set", status: video.publishWhenReady ? "published" : "ready", durationS: asset.durationS };
}
