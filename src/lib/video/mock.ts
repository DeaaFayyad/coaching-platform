import "server-only";
import { randomBytes } from "node:crypto";
import { readEvent } from "./events";
import { createDiskStore, type MockStore } from "./mock-store";
import { signMockToken, signWebhook, verifyMockToken, verifyWebhookSignature, type MockClaims } from "./tokens";
import { VideoProviderError, type CreateUploadOptions, type VideoProvider } from "./types";
import { buildVtt, type Cue } from "./vtt";

/**
 * A video provider that needs no account (PLAN-v4): for development, tests and the public demo. It takes the same chunked
 * upload, keeps files in a local folder or a private bucket (mock-store.ts), pretends to process them, writes made-up
 * captions, and signs its webhooks and playback links the way the real one does. It does not transcode.
 */
export type MockConfig = {
  /** How long "processing" takes. */
  processingMs: number;
  now?: () => number;
} & ({ dir: string } | { store: MockStore });

export const MOCK_CHUNK_BYTES = 4 * 1024 * 1024; // under the 4.5 MB a serverless function accepts

interface UploadMeta {
  videoId: string;
  media: CreateUploadOptions["media"];
  mimeType: string;
  bytes: number;
  durationS: number;
  assetId: string | null;
}

export interface MockAsset {
  media: CreateUploadOptions["media"];
  mimeType: string;
  durationS: number;
  createdAt: number;
  clip: { startS: number; endS: number | null } | null;
}

export interface ChunkResult {
  received: number;
  complete: boolean;
  assetId: string | null;
}

// Ids are our own and fixed in shape, so nothing from a request can name a path outside the folder.
const ID = /^(up|as)_[a-f0-9]{32}$/;
const newId = (prefix: "up" | "as") => `${prefix}_${randomBytes(16).toString("hex")}`;

const LINES = [
  "Here is your review for this week.",
  "Your training was consistent, which is the main thing.",
  "Squats moved well, so we will add a little weight.",
  "Let's keep an eye on sleep before the harder sessions.",
  "Nutrition was close to the plan on most days.",
  "For next week, aim for the same three sessions.",
  "Send me a video of your deadlift when you can.",
  "Nice work, and talk soon.",
];

/** Captions spread across the recording, a few seconds each. */
export function mockCues(durationS: number): Cue[] {
  const length = Math.max(1, durationS);
  const count = Math.min(LINES.length, Math.max(1, Math.round(length / 4)));
  const step = length / count;
  return Array.from({ length: count }, (_, i) => ({ start: i * step, end: (i + 1) * step, text: LINES[i] }));
}

export interface MockProvider extends VideoProvider {
  /** For the mock's own upload and playback routes. */
  receiveChunk(uploadId: string, range: { start: number; end: number; total: number }, data: Uint8Array): Promise<ChunkResult>;
  readMedia(assetId: string, downloadAs?: string): Promise<({ asset: MockAsset; size: number } & ({ path: string } | { url: string })) | null>;
  checkToken(token: string | null, id: string, use: MockClaims["use"]): Promise<boolean>;
  /** A webhook request signed as the provider would sign it, to hand to the same handler Mux's go to. */
  webhookRequest(type: string, data: Record<string, string>): Promise<Request>;
  processingMs: number;
}

export function createMockProvider(config: MockConfig): MockProvider {
  const now = config.now ?? Date.now;
  const store = "store" in config ? config.store : createDiskStore(config.dir);
  const name = (folder: "uploads" | "assets", id: string, ext: "json" | "bin") => {
    if (!ID.test(id)) throw new VideoProviderError("mock_bad_id");
    return `${folder}/${id}.${ext}`;
  };
  const secret = () => store.secret();

  async function readJson<T>(file: string): Promise<T | null> {
    const text = await store.read(file);
    return text === null ? null : (JSON.parse(text) as T);
  }
  const writeJson = (file: string, value: unknown) => store.write(file, JSON.stringify(value), "application/json");

  const url = async (assetId: string, file: string, use: MockClaims["use"], expiresAtS: number) =>
    `/api/video/mock/media/${assetId}/${file}?token=${signMockToken({ id: assetId, use, exp: expiresAtS }, await secret())}`;

  async function receiveChunk(uploadId: string, range: { start: number; end: number; total: number }, data: Uint8Array): Promise<ChunkResult> {
    const meta = await readJson<UploadMeta>(name("uploads", uploadId, "json"));
    if (!meta) throw new VideoProviderError("mock_no_upload", 404);
    if (meta.assetId) return { received: meta.bytes, complete: true, assetId: meta.assetId };
    if (range.total !== meta.bytes || range.start < 0 || range.end < range.start || range.end >= range.total || data.byteLength !== range.end - range.start + 1) {
      throw new VideoProviderError("mock_bad_range", 400);
    }
    const part = name("uploads", uploadId, "bin");
    const have = await store.partSize(part);
    // A gap would leave a hole: say what has arrived so the sender goes back to it.
    if (range.start > have) return { received: have, complete: false, assetId: null };
    await store.writePart(part, range.start, data);
    const received = await store.partSize(part);
    if (received < meta.bytes) return { received, complete: false, assetId: null };

    const assetId = newId("as");
    await store.finishPart(part, name("assets", assetId, "bin"), meta.mimeType);
    const asset: MockAsset = { media: meta.media, mimeType: meta.mimeType, durationS: meta.durationS, createdAt: now(), clip: null };
    await writeJson(name("assets", assetId, "json"), asset);
    await writeJson(name("uploads", uploadId, "json"), { ...meta, assetId });
    return { received, complete: true, assetId };
  }

  const readyAt = (a: MockAsset) => now() - a.createdAt >= config.processingMs;
  const lengthOf = (a: MockAsset) => (a.clip ? Math.max(0, (a.clip.endS ?? a.durationS) - a.clip.startS) : a.durationS);

  return {
    name: "mock",
    canClip: true,
    processingMs: config.processingMs,

    async createUpload(options) {
      const uploadId = newId("up");
      const meta: UploadMeta = { videoId: options.videoId, media: options.media, mimeType: options.mimeType, bytes: options.bytes, durationS: options.durationHintS, assetId: null };
      await writeJson(name("uploads", uploadId, "json"), meta);
      const token = signMockToken({ id: uploadId, use: "upload", exp: Math.floor(now() / 1000) + 6 * 3600 }, await secret());
      return { uploadId, url: `/api/video/mock/upload/${uploadId}?token=${token}`, chunkBytes: MOCK_CHUNK_BYTES };
    },

    async assetIdForUpload(uploadId) {
      return (await readJson<UploadMeta>(name("uploads", uploadId, "json")))?.assetId ?? null;
    },

    async getAsset(assetId) {
      const a = await readJson<MockAsset>(name("assets", assetId, "json"));
      if (!a) return null;
      const ready = readyAt(a);
      return { assetId, status: ready ? "ready" : "preparing", playbackId: `play_${assetId}`, durationS: ready ? lengthOf(a) : null, // Voice notes get no captions here, which exercises the transcription fallback (a provider may well do the same).
        textTrack: a.media === "audio" ? null : { id: "captions", status: ready ? "ready" : "preparing", language: "en" } };
    },

    async getCaptions(ref) {
      const a = await readJson<MockAsset>(name("assets", ref.assetId, "json"));
      return a && readyAt(a) ? buildVtt(mockCues(lengthOf(a))) : null;
    },

    async createSignedPlayback(ref, ttlSeconds) {
      const a = await readJson<MockAsset>(name("assets", ref.assetId, "json"));
      if (!a) throw new VideoProviderError("mock_no_asset", 404);
      const exp = Math.floor(now() / 1000) + ttlSeconds;
      // A "trim" here is a time window the player honours; nothing is cut from the file.
      const window = a.clip ? `#t=${a.clip.startS},${a.clip.endS ?? ""}` : "";
      return {
        src: `${await url(ref.assetId, "media", "view", exp)}${window}`,
        type: "file",
        posterUrl: a.media === "video" ? await url(ref.assetId, "thumbnail.svg", "view", exp) : null,
        storyboardUrl: null,
        expiresAt: exp * 1000,
      };
    },

    async createDownload(ref, ttlSeconds) {
      const exp = Math.floor(now() / 1000) + ttlSeconds;
      return { url: await url(ref.assetId, "media", "download", exp), expiresAt: exp * 1000 };
    },

    async clipAsset(assetId, range) {
      const source = await readJson<MockAsset>(name("assets", assetId, "json"));
      if (!source) throw new VideoProviderError("mock_no_asset", 404);
      const id = newId("as");
      await store.copy(name("assets", assetId, "bin"), name("assets", id, "bin"));
      await writeJson(name("assets", id, "json"), { ...source, createdAt: now(), clip: range } satisfies MockAsset);
      return { assetId: id };
    },

    async deleteAsset(assetId) {
      if (!ID.test(assetId)) return; // not one of ours, so there is nothing of ours to remove
      await store.remove(name("assets", assetId, "json"), name("assets", assetId, "bin"));
    },

    async cancelUpload(uploadId) {
      if (!ID.test(uploadId)) return;
      await store.remove(name("uploads", uploadId, "json"), name("uploads", uploadId, "bin"));
    },

    async handleWebhook(request) {
      const body = await request.text();
      if (!verifyWebhookSignature(request.headers.get("mock-signature"), body, await secret(), Math.floor(now() / 1000))) return { verified: false };
      return { verified: true, event: readEvent(body) };
    },

    receiveChunk,

    async readMedia(assetId, downloadAs) {
      const asset = await readJson<MockAsset>(name("assets", assetId, "json"));
      if (!asset) return null;
      const file = await store.locate(name("assets", assetId, "bin"), downloadAs ?? null);
      return file ? { ...file, asset } : null;
    },

    async checkToken(token, id, use) {
      return verifyMockToken(token, await secret(), { id, use }, Math.floor(now() / 1000)) !== null;
    },

    async webhookRequest(type, data) {
      const body = JSON.stringify({ type, data });
      return new Request("http://mock.local/api/video/webhook", { method: "POST", headers: { "content-type": "application/json", "mock-signature": signWebhook(body, await secret(), Math.floor(now() / 1000)) }, body });
    },
  };
}
