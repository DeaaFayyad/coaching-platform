import "server-only";
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readEvent } from "./events";
import { signMockToken, signWebhook, verifyMockToken, verifyWebhookSignature, type MockClaims } from "./tokens";
import { VideoProviderError, type CreateUploadOptions, type VideoProvider } from "./types";
import { buildVtt, type Cue } from "./vtt";

/**
 * A video provider that needs no account (PLAN-v4): for development and tests. It takes the same chunked upload, keeps files in
 * a local folder, pretends to process them, writes made-up captions, and signs its webhooks and playback links the way the real
 * one does. It does not transcode, and it is no use on a host with no lasting disk.
 */
export interface MockConfig {
  dir: string;
  /** How long "processing" takes. */
  processingMs: number;
  now?: () => number;
}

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
  readMedia(assetId: string): Promise<{ path: string; size: number; asset: MockAsset } | null>;
  checkToken(token: string | null, id: string, use: MockClaims["use"]): Promise<boolean>;
  /** A webhook request signed as the provider would sign it, to hand to the same handler Mux's go to. */
  webhookRequest(type: string, data: Record<string, string>): Promise<Request>;
  processingMs: number;
}

export function createMockProvider(config: MockConfig): MockProvider {
  const now = config.now ?? Date.now;
  const uploads = join(/* turbopackIgnore: true */ config.dir, "uploads");
  const assets = join(/* turbopackIgnore: true */ config.dir, "assets");
  const metaPath = (dir: string, id: string) => {
    if (!ID.test(id)) throw new VideoProviderError("mock_bad_id");
    return join(/* turbopackIgnore: true */ dir, `${id}.json`);
  };
  const filePath = (dir: string, id: string) => metaPath(dir, id).replace(/\.json$/, ".bin");

  let cachedSecret: string | undefined;
  /** Made once and kept in the folder, so links survive a restart and no key has to be configured. */
  async function secret(): Promise<string> {
    if (cachedSecret) return cachedSecret;
    const path = join(/* turbopackIgnore: true */ config.dir, "secret");
    await mkdir(config.dir, { recursive: true });
    await writeFile(path, randomBytes(32).toString("hex"), { flag: "wx" }).catch(() => undefined);
    cachedSecret = (await readFile(path, "utf8")).trim();
    return cachedSecret;
  }

  async function readJson<T>(path: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(path, "utf8")) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  const sizeOf = async (path: string) => stat(path).then((s) => s.size, () => 0);

  const url = async (assetId: string, file: string, use: MockClaims["use"], expiresAtS: number) =>
    `/api/video/mock/media/${assetId}/${file}?token=${signMockToken({ id: assetId, use, exp: expiresAtS }, await secret())}`;

  async function receiveChunk(uploadId: string, range: { start: number; end: number; total: number }, data: Uint8Array): Promise<ChunkResult> {
    const meta = await readJson<UploadMeta>(metaPath(uploads, uploadId));
    if (!meta) throw new VideoProviderError("mock_no_upload", 404);
    if (meta.assetId) return { received: meta.bytes, complete: true, assetId: meta.assetId };
    if (range.total !== meta.bytes || range.start < 0 || range.end < range.start || range.end >= range.total || data.byteLength !== range.end - range.start + 1) {
      throw new VideoProviderError("mock_bad_range", 400);
    }
    const part = filePath(uploads, uploadId);
    const have = await sizeOf(part);
    // A gap would leave a hole: say what has arrived so the sender goes back to it.
    if (range.start > have) return { received: have, complete: false, assetId: null };
    const handle = await open(part, have === 0 ? "w" : "r+");
    try {
      await handle.write(data, 0, data.byteLength, range.start); // writing at the position makes a repeat harmless
    } finally {
      await handle.close();
    }
    const received = await sizeOf(part);
    if (received < meta.bytes) return { received, complete: false, assetId: null };

    const assetId = newId("as");
    await mkdir(assets, { recursive: true });
    await copyFile(part, filePath(assets, assetId));
    const asset: MockAsset = { media: meta.media, mimeType: meta.mimeType, durationS: meta.durationS, createdAt: now(), clip: null };
    await writeFile(metaPath(assets, assetId), JSON.stringify(asset));
    await writeFile(metaPath(uploads, uploadId), JSON.stringify({ ...meta, assetId }));
    await rm(part, { force: true });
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
      await mkdir(uploads, { recursive: true });
      const meta: UploadMeta = { videoId: options.videoId, media: options.media, mimeType: options.mimeType, bytes: options.bytes, durationS: options.durationHintS, assetId: null };
      await writeFile(metaPath(uploads, uploadId), JSON.stringify(meta));
      const token = signMockToken({ id: uploadId, use: "upload", exp: Math.floor(now() / 1000) + 6 * 3600 }, await secret());
      return { uploadId, url: `/api/video/mock/upload/${uploadId}?token=${token}`, chunkBytes: MOCK_CHUNK_BYTES };
    },

    async assetIdForUpload(uploadId) {
      return (await readJson<UploadMeta>(metaPath(uploads, uploadId)))?.assetId ?? null;
    },

    async getAsset(assetId) {
      const a = await readJson<MockAsset>(metaPath(assets, assetId));
      if (!a) return null;
      const ready = readyAt(a);
      return { assetId, status: ready ? "ready" : "preparing", playbackId: `play_${assetId}`, durationS: ready ? lengthOf(a) : null, // Voice notes get no captions here, which exercises the transcription fallback (a provider may well do the same).
        textTrack: a.media === "audio" ? null : { id: "captions", status: ready ? "ready" : "preparing", language: "en" } };
    },

    async getCaptions(ref) {
      const a = await readJson<MockAsset>(metaPath(assets, ref.assetId));
      return a && readyAt(a) ? buildVtt(mockCues(lengthOf(a))) : null;
    },

    async createSignedPlayback(ref, ttlSeconds) {
      const a = await readJson<MockAsset>(metaPath(assets, ref.assetId));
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
      const source = await readJson<MockAsset>(metaPath(assets, assetId));
      if (!source) throw new VideoProviderError("mock_no_asset", 404);
      const id = newId("as");
      await copyFile(filePath(assets, assetId), filePath(assets, id));
      await writeFile(metaPath(assets, id), JSON.stringify({ ...source, createdAt: now(), clip: range } satisfies MockAsset));
      return { assetId: id };
    },

    async deleteAsset(assetId) {
      if (!ID.test(assetId)) return; // not one of ours, so there is nothing of ours to remove
      await Promise.all([rm(metaPath(assets, assetId), { force: true }), rm(filePath(assets, assetId), { force: true })]);
    },

    async cancelUpload(uploadId) {
      if (!ID.test(uploadId)) return;
      await Promise.all([rm(metaPath(uploads, uploadId), { force: true }), rm(filePath(uploads, uploadId), { force: true })]);
    },

    async handleWebhook(request) {
      const body = await request.text();
      if (!verifyWebhookSignature(request.headers.get("mock-signature"), body, await secret(), Math.floor(now() / 1000))) return { verified: false };
      return { verified: true, event: readEvent(body) };
    },

    receiveChunk,

    async readMedia(assetId) {
      const asset = await readJson<MockAsset>(metaPath(assets, assetId));
      if (!asset) return null;
      const path = filePath(assets, assetId);
      return { path, size: await sizeOf(path), asset };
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
