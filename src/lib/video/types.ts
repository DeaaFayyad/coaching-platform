/**
 * The shapes every video provider speaks (PLAN-v4 section 4). Safe to import anywhere: types only.
 * The app knows two providers, Mux and a mock that needs no keys; nothing outside `lib/video` knows which one is in use.
 */
export type ProviderName = "mux" | "mock";
export type MediaKind = "video" | "audio";

export interface CreateUploadOptions {
  /** Our own id for the video, sent along so the provider's record can be traced back. */
  videoId: string;
  media: MediaKind;
  mimeType: string;
  bytes: number;
  /** How long the browser says the recording is. Mux measures it itself; the mock has nothing else to go on. */
  durationHintS: number;
  /** The site the browser uploads from. */
  corsOrigin: string;
}

export interface UploadTicket {
  uploadId: string;
  url: string;
  /** Send the file in pieces of exactly this size (the last may be smaller). */
  chunkBytes: number;
}

export interface ProviderAsset {
  assetId: string;
  status: "preparing" | "ready" | "errored";
  playbackId: string | null;
  durationS: number | null;
  /** The generated captions, if the provider has made or is making them. */
  textTrack: { id: string; status: "preparing" | "ready" | "errored"; language: string } | null;
}

/** What we need to hand back to the provider about one stored video. Never sent to a browser. */
export interface AssetRef {
  assetId: string;
  playbackId: string;
  media: MediaKind;
}

export interface Playback {
  src: string;
  /** "hls" needs hls.js outside Safari; "file" plays as it is. */
  type: "hls" | "file";
  posterUrl: string | null;
  /** A WebVTT file of thumbnail positions for the scrub bar, where the provider makes one. */
  storyboardUrl: string | null;
  /** When these addresses stop working (milliseconds since the epoch). */
  expiresAt: number;
}

export interface Download {
  url: string;
  expiresAt: number;
}

/** A webhook reduced to which thing changed. Its state is then read from the provider, never taken from the payload. */
export interface WebhookEvent {
  type: string;
  assetId: string | null;
  uploadId: string | null;
}

export type WebhookResult = { verified: false } | { verified: true; event: WebhookEvent | null };

export interface VideoProvider {
  readonly name: ProviderName;
  /** Whether a trim can be applied (otherwise the trim controls are not offered). */
  readonly canClip: boolean;
  createUpload(options: CreateUploadOptions): Promise<UploadTicket>;
  /** The asset made from an upload, once there is one. */
  assetIdForUpload(uploadId: string): Promise<string | null>;
  /** Null when the provider has no such asset. */
  getAsset(assetId: string): Promise<ProviderAsset | null>;
  /** The captions as WebVTT, or null while there are none. */
  getCaptions(ref: AssetRef, trackId: string): Promise<string | null>;
  createSignedPlayback(ref: AssetRef, ttlSeconds: number): Promise<Playback>;
  /** A temporary link to the file itself, for the person's own data export. Null while the provider is preparing it. */
  createDownload(ref: AssetRef, ttlSeconds: number): Promise<Download | null>;
  /** Makes a new, shorter asset. The old one is deleted by the caller. */
  clipAsset(assetId: string, range: { startS: number; endS: number | null }): Promise<{ assetId: string }>;
  /** Something already gone counts as deleted. */
  deleteAsset(assetId: string): Promise<void>;
  cancelUpload(uploadId: string): Promise<void>;
  handleWebhook(request: Request): Promise<WebhookResult>;
}

export class VideoProviderError extends Error {
  constructor(
    /** A short code, safe to log and store. */
    public readonly code: string,
    public readonly status?: number,
  ) {
    super(`video provider: ${code}`);
    this.name = "VideoProviderError";
  }
}
