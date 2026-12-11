import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createMuxProvider, type MuxConfig } from "./mux";
import { signWebhook } from "./tokens";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const NOW = 1_900_000_000_000;

function setup(responses: Record<string, unknown>, extra: Partial<MuxConfig> = {}) {
  const calls: { method: string; url: string; body: Record<string, unknown> | null; auth: string | null }[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init?.headers).get("authorization") });
    const key = `${method} ${String(url).replace("https://api.mux.com", "")}`;
    if (!(key in responses)) return new Response("", { status: 404 });
    const value = responses[key];
    return typeof value === "number" ? new Response(null, { status: value }) : new Response(JSON.stringify({ data: value }), { status: 200 });
  }) as typeof fetch;
  const provider = createMuxProvider({ tokenId: "id", tokenSecret: "secret", signingKeyId: "kid", signingPrivateKey: privateKey, webhookSecret: "whsec", fetch: fakeFetch, now: () => NOW, ...extra });
  return { provider, calls };
}

describe("Mux provider", () => {
  it("asks for a direct upload with signed playback only, captions, and basic quality", async () => {
    const { provider, calls } = setup({ "POST /video/v1/uploads": { id: "up1", url: "https://upload.example/u" } });
    const ticket = await provider.createUpload({ videoId: "v1", media: "video", mimeType: "video/mp4", bytes: 10, durationHintS: 5, corsOrigin: "https://app.example" });
    expect(ticket).toMatchObject({ uploadId: "up1", url: "https://upload.example/u" });
    expect(ticket.chunkBytes % (256 * 1024)).toBe(0);
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("id:secret").toString("base64")}`);
    expect(calls[0].body).toMatchObject({ cors_origin: "https://app.example", new_asset_settings: { playback_policies: ["signed"], video_quality: "basic", passthrough: "v1", inputs: [{ generated_subtitles: [{ language_code: "en" }] }] } });
    expect(JSON.stringify(calls[0].body)).not.toContain("public");
  });

  it("only ever offers a signed playback id", async () => {
    const { provider } = setup({ "GET /video/v1/assets/a1": { id: "a1", status: "ready", duration: 61.5, playback_ids: [{ id: "pub", policy: "public" }, { id: "sig", policy: "signed" }], tracks: [{ id: "t1", type: "text", text_source: "generated_vod", status: "ready", language_code: "en" }] } });
    expect(await provider.getAsset("a1")).toEqual({ assetId: "a1", status: "ready", playbackId: "sig", durationS: 61.5, textTrack: { id: "t1", status: "ready", language: "en" } });
    expect(await provider.getAsset("gone")).toBeNull();
  });

  it("signs the stream, thumbnail and storyboard, each with its own audience, for the asked time", async () => {
    const { provider } = setup({});
    const p = await provider.createSignedPlayback({ assetId: "a1", playbackId: "sig", media: "video" }, 3600);
    expect(p.expiresAt).toBe(NOW + 3_600_000);
    const audience = (u: string) => JSON.parse(Buffer.from(new URL(u).searchParams.get("token")!.split(".")[1], "base64url").toString()).aud;
    expect([audience(p.src), audience(p.posterUrl!), audience(p.storyboardUrl!)]).toEqual(["v", "t", "s"]);
    expect(p.src).toMatch(/^https:\/\/stream\.mux\.com\/sig\.m3u8\?token=/);
    const audio = await provider.createSignedPlayback({ assetId: "a1", playbackId: "sig", media: "audio" }, 60);
    expect(audio.posterUrl).toBeNull();
  });

  it("refuses to make a link with no signing key (rather than an unsigned one)", async () => {
    const { provider } = setup({}, { signingPrivateKey: undefined });
    await expect(provider.createSignedPlayback({ assetId: "a", playbackId: "p", media: "video" }, 60)).rejects.toMatchObject({ code: "mux_no_signing_key" });
  });

  it("clips into a new signed asset and treats an already-deleted one as deleted", async () => {
    const { provider, calls } = setup({ "POST /video/v1/assets": { id: "a2" } });
    expect(await provider.clipAsset("a1", { startS: 5, endS: null })).toEqual({ assetId: "a2" });
    expect(calls[0].body).toMatchObject({ playback_policies: ["signed"], inputs: [{ url: "mux://assets/a1", start_time: 5 }] });
    await expect(provider.deleteAsset("gone")).resolves.toBeUndefined();
  });

  it("reports a failure as a code, without the response body", async () => {
    const { provider } = setup({ "DELETE /video/v1/assets/a1": 500 });
    await expect(provider.deleteAsset("a1")).rejects.toMatchObject({ code: "mux_500" });
  });

  it("asks for a temporary download once, then hands over the link", async () => {
    const preparing = setup({ "GET /video/v1/assets/a1": { id: "a1" }, "PUT /video/v1/assets/a1/master-access": {} });
    expect(await preparing.provider.createDownload({ assetId: "a1", playbackId: "p", media: "video" }, 600)).toBeNull();
    expect(preparing.calls.map((c) => c.method)).toEqual(["GET", "PUT"]);
    const ready = setup({ "GET /video/v1/assets/a1": { id: "a1", master: { status: "ready", url: "https://master.example/f" } } });
    expect(await ready.provider.createDownload({ assetId: "a1", playbackId: "p", media: "video" }, 600)).toMatchObject({ url: "https://master.example/f" });
  });

  describe("webhooks", () => {
    const send = (body: string, header?: string) => new Request("https://app.example/api/video/webhook", { method: "POST", headers: header ? { "mux-signature": header } : {}, body });
    const signed = (payload: object) => {
      const body = JSON.stringify(payload);
      return send(body, signWebhook(body, "whsec", NOW / 1000));
    };

    it("rejects an unsigned or wrongly signed call", async () => {
      const { provider } = setup({});
      expect(await provider.handleWebhook(send("{}"))).toEqual({ verified: false });
      expect(await provider.handleWebhook(send("{}", signWebhook("{}", "wrong", NOW / 1000)))).toEqual({ verified: false });
    });
    it("takes only ids from a signed one", async () => {
      const { provider } = setup({});
      const of = async (payload: object) => (await provider.handleWebhook(signed(payload))) as { event: unknown };
      expect((await of({ type: "video.upload.asset_created", data: { id: "up1", asset_id: "a1" } })).event).toEqual({ type: "video.upload.asset_created", uploadId: "up1", assetId: "a1" });
      expect((await of({ type: "video.asset.ready", data: { id: "a1", upload_id: "up1" } })).event).toEqual({ type: "video.asset.ready", assetId: "a1", uploadId: "up1" });
      expect((await of({ type: "video.asset.track.ready", data: { id: "t1", asset_id: "a1" } })).event).toEqual({ type: "video.asset.track.ready", assetId: "a1", uploadId: null });
      expect((await of({ type: "video.live_stream.idle", data: { id: "x" } })).event).toBeNull();
    });
  });
});
