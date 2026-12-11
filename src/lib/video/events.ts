import type { WebhookEvent } from "./types";

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * Reduces a Mux-shaped webhook body to "which asset or upload changed". Only ids are taken from it; what happened to them is
 * read from the provider afterwards, so a payload we misread can't change a video's state.
 */
export function readEvent(body: string): WebhookEvent | null {
  let payload: { type?: unknown; data?: Record<string, unknown> };
  try {
    payload = JSON.parse(body);
  } catch {
    return null;
  }
  const type = str(payload?.type);
  const data = payload?.data;
  if (!type || !type.startsWith("video.") || !data || typeof data !== "object") return null;
  if (type.startsWith("video.upload.")) return { type, uploadId: str(data.id), assetId: str(data.asset_id) };
  // A track event is about a track; the asset is named beside it.
  if (type.startsWith("video.asset.track.")) return { type, assetId: str(data.asset_id), uploadId: null };
  if (type.startsWith("video.asset.")) return { type, assetId: str(data.id), uploadId: str(data.upload_id) };
  return null;
}
