import "server-only";
import { readEvent } from "./events";
import { signMuxToken, verifyWebhookSignature, type MuxAudience } from "./tokens";
import { VideoProviderError, type AssetRef, type ProviderAsset, type VideoProvider } from "./types";

/**
 * Mux, over its REST API (no SDK). Videos are created with signed playback only: there is no address that works without a
 * token this server made. Basic quality, 1080p at most, captions generated on arrival.
 */
export interface MuxConfig {
  tokenId: string;
  tokenSecret: string;
  signingKeyId?: string;
  signingPrivateKey?: string;
  webhookSecret?: string;
  /** Limits playback to our own domain; made once in Mux (docs/video-privacy.md). */
  restrictionId?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

const API = "https://api.mux.com";
export const MUX_CHUNK_BYTES = 8 * 1024 * 1024; // must be a multiple of 256 KiB
const UPLOAD_WINDOW_SECONDS = 6 * 3600;

interface MuxAssetBody {
  id: string;
  status?: string;
  duration?: number;
  playback_ids?: { id: string; policy: string }[];
  tracks?: { id: string; type: string; status?: string; text_source?: string; language_code?: string }[];
  master?: { status?: string; url?: string };
}

export function createMuxProvider(config: MuxConfig): VideoProvider {
  const http = config.fetch ?? fetch;
  const now = config.now ?? Date.now;
  const auth = `Basic ${Buffer.from(`${config.tokenId}:${config.tokenSecret}`).toString("base64")}`;

  /** `data` from a Mux response, or null for 404. Anything else that isn't a success is an error with a code only. */
  async function api<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    let res: Response;
    try {
      res = await http(`${API}${path}`, { method, headers: { authorization: auth, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    } catch {
      throw new VideoProviderError("mux_unreachable");
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new VideoProviderError(`mux_${res.status}`, res.status);
    if (res.status === 204) return {} as T;
    return ((await res.json()) as { data: T }).data;
  }

  function token(playbackId: string, audience: MuxAudience, ttlSeconds: number): { token: string; expiresAt: number } {
    if (!config.signingKeyId || !config.signingPrivateKey) throw new VideoProviderError("mux_no_signing_key");
    const exp = Math.floor(now() / 1000) + ttlSeconds;
    return { token: signMuxToken({ playbackId, audience, expiresAt: exp, keyId: config.signingKeyId, privateKey: config.signingPrivateKey, restrictionId: config.restrictionId }), expiresAt: exp * 1000 };
  }

  const assetOf = (a: MuxAssetBody): ProviderAsset => {
    const track = a.tracks?.find((t) => t.type === "text" && t.text_source?.startsWith("generated"));
    const state = (s: string | undefined) => (s === "ready" ? "ready" : s === "errored" ? "errored" : "preparing");
    return {
      assetId: a.id,
      status: state(a.status),
      // Only ever a signed id: a public one would be a link anyone could share.
      playbackId: a.playback_ids?.find((p) => p.policy === "signed")?.id ?? null,
      durationS: typeof a.duration === "number" ? a.duration : null,
      textTrack: track ? { id: track.id, status: state(track.status), language: track.language_code ?? "en" } : null,
    };
  };

  const newAssetSettings = { playback_policies: ["signed"], video_quality: "basic", max_resolution_tier: "1080p" };

  return {
    name: "mux",
    canClip: true,

    async createUpload(options) {
      const data = await api<{ id: string; url: string }>("POST", "/video/v1/uploads", {
        cors_origin: options.corsOrigin,
        timeout: UPLOAD_WINDOW_SECONDS,
        new_asset_settings: { ...newAssetSettings, passthrough: options.videoId, inputs: [{ generated_subtitles: [{ language_code: "en", name: "English" }] }] },
      });
      if (!data?.url) throw new VideoProviderError("mux_no_upload_url");
      return { uploadId: data.id, url: data.url, chunkBytes: MUX_CHUNK_BYTES };
    },

    async assetIdForUpload(uploadId) {
      const data = await api<{ asset_id?: string }>("GET", `/video/v1/uploads/${encodeURIComponent(uploadId)}`);
      return data?.asset_id ?? null;
    },

    async getAsset(assetId) {
      const data = await api<MuxAssetBody>("GET", `/video/v1/assets/${encodeURIComponent(assetId)}`);
      return data ? assetOf(data) : null;
    },

    async getCaptions(ref: AssetRef, trackId) {
      const { token: t } = token(ref.playbackId, "v", 300);
      const res = await http(`https://stream.mux.com/${encodeURIComponent(ref.playbackId)}/text/${encodeURIComponent(trackId)}.vtt?token=${t}`, { cache: "no-store" });
      return res.ok ? await res.text() : null;
    },

    async createSignedPlayback(ref, ttlSeconds) {
      const id = encodeURIComponent(ref.playbackId);
      const video = token(ref.playbackId, "v", ttlSeconds);
      const picture = ref.media === "video";
      return {
        src: `https://stream.mux.com/${id}.m3u8?token=${video.token}`,
        type: "hls",
        posterUrl: picture ? `https://image.mux.com/${id}/thumbnail.webp?token=${token(ref.playbackId, "t", ttlSeconds).token}` : null,
        storyboardUrl: picture ? `https://image.mux.com/${id}/storyboard.vtt?token=${token(ref.playbackId, "s", ttlSeconds).token}` : null,
        expiresAt: video.expiresAt,
      };
    },

    async createDownload(ref) {
      // Mux makes a temporary master file on request, valid for about a day. The first ask starts it.
      const path = `/video/v1/assets/${encodeURIComponent(ref.assetId)}`;
      const asset = await api<MuxAssetBody>("GET", path);
      if (!asset) return null;
      if (asset.master?.status === "ready" && asset.master.url) return { url: asset.master.url, expiresAt: now() + 24 * 3600 * 1000 };
      if (asset.master?.status !== "preparing") await api("PUT", `${path}/master-access`, { master_access: "temporary" });
      return null;
    },

    async clipAsset(assetId, range) {
      const data = await api<{ id: string }>("POST", "/video/v1/assets", {
        ...newAssetSettings,
        inputs: [{ url: `mux://assets/${assetId}`, start_time: range.startS, ...(range.endS === null ? {} : { end_time: range.endS }) }],
      });
      if (!data?.id) throw new VideoProviderError("mux_clip_failed");
      return { assetId: data.id };
    },

    async deleteAsset(assetId) {
      await api("DELETE", `/video/v1/assets/${encodeURIComponent(assetId)}`);
    },

    async cancelUpload(uploadId) {
      try {
        await api("PUT", `/video/v1/uploads/${encodeURIComponent(uploadId)}/cancel`);
      } catch (e) {
        // An upload that already finished (or timed out) can't be cancelled, and doesn't need to be.
        if (!(e instanceof VideoProviderError && e.status !== undefined && e.status < 500)) throw e;
      }
    },

    async handleWebhook(request) {
      const body = await request.text();
      if (!verifyWebhookSignature(request.headers.get("mux-signature"), body, config.webhookSecret ?? "", Math.floor(now() / 1000))) return { verified: false };
      return { verified: true, event: readEvent(body) };
    },
  };
}
