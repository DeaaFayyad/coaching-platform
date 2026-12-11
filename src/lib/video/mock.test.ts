import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockProvider, mockCues } from "./mock";
import { videoMode } from "./provider";
import { parseVtt } from "./vtt";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "video-mock-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const upload = { videoId: "v1", media: "video" as const, mimeType: "video/webm", bytes: 10, durationHintS: 20, corsOrigin: "http://localhost:3000" };
const tokenOf = (url: string) => new URL(url, "http://x").searchParams.get("token");

describe("the mock video provider", () => {
  it("takes a file in pieces, survives a repeat and a gap, then processes it", async () => {
    let clock = 1_000_000;
    const p = createMockProvider({ dir, processingMs: 1000, now: () => clock });
    const ticket = await p.createUpload(upload);
    expect(ticket.url).toMatch(/^\/api\/video\/mock\/upload\/up_[a-f0-9]{32}\?token=/);
    expect(await p.checkToken(tokenOf(ticket.url), ticket.uploadId, "upload")).toBe(true);

    const bytes = new TextEncoder().encode("0123456789");
    const send = (start: number, end: number) => p.receiveChunk(ticket.uploadId, { start, end, total: 10 }, bytes.slice(start, end + 1));
    expect(await send(0, 3)).toMatchObject({ received: 4, complete: false });
    expect(await send(0, 3)).toMatchObject({ received: 4 }); // sent twice
    expect(await send(7, 9)).toMatchObject({ received: 4, complete: false }); // skipped ahead: told where to go back to
    expect(await p.assetIdForUpload(ticket.uploadId)).toBeNull();
    const done = await send(4, 9);
    expect(done).toMatchObject({ received: 10, complete: true });
    expect(await send(4, 9)).toMatchObject({ complete: true, assetId: done.assetId }); // the last answer got lost: same asset

    const assetId = done.assetId!;
    expect(await p.getAsset(assetId)).toMatchObject({ status: "preparing", durationS: null });
    clock += 1000;
    expect(await p.getAsset(assetId)).toMatchObject({ status: "ready", durationS: 20, playbackId: `play_${assetId}` });
    const ref = { assetId, playbackId: `play_${assetId}`, media: "video" as const };
    expect(parseVtt((await p.getCaptions(ref, "captions"))!).length).toBeGreaterThan(1);
    expect((await p.readMedia(assetId))?.size).toBe(10);

    const play = await p.createSignedPlayback(ref, 3600);
    expect(await p.checkToken(tokenOf(play.src), assetId, "view")).toBe(true);
    expect(await p.checkToken(tokenOf(play.src), assetId, "download")).toBe(false);
    clock += 3_600_000;
    expect(await p.checkToken(tokenOf(play.src), assetId, "view")).toBe(false);

    // A trim is a new asset with a window; deleting the original leaves it whole.
    const clip = await p.clipAsset(assetId, { startS: 5, endS: 15 });
    await p.deleteAsset(assetId);
    expect(await p.getAsset(assetId)).toBeNull();
    clock += 1000;
    expect(await p.getAsset(clip.assetId)).toMatchObject({ status: "ready", durationS: 10 });
    expect((await p.createSignedPlayback({ ...ref, assetId: clip.assetId }, 60)).src).toMatch(/#t=5,15$/);
    await expect(p.deleteAsset(assetId)).resolves.toBeUndefined();
  });

  it("refuses a range that doesn't match, and ids that could be paths", async () => {
    const p = createMockProvider({ dir, processingMs: 0 });
    const { uploadId } = await p.createUpload(upload);
    await expect(p.receiveChunk(uploadId, { start: 0, end: 3, total: 11 }, new Uint8Array(4))).rejects.toMatchObject({ code: "mock_bad_range" });
    await expect(p.receiveChunk(uploadId, { start: 0, end: 3, total: 10 }, new Uint8Array(2))).rejects.toMatchObject({ code: "mock_bad_range" });
    await expect(p.receiveChunk("../../etc/passwd", { start: 0, end: 0, total: 10 }, new Uint8Array(1))).rejects.toMatchObject({ code: "mock_bad_id" });
    await expect(p.getAsset("../secret")).rejects.toMatchObject({ code: "mock_bad_id" });
  });

  it("signs its webhooks, and rejects anyone else's", async () => {
    const p = createMockProvider({ dir, processingMs: 0 });
    const ok = await p.handleWebhook(await p.webhookRequest("video.asset.ready", { id: "as_1" }));
    expect(ok).toEqual({ verified: true, event: { type: "video.asset.ready", assetId: "as_1", uploadId: null } });
    const forged = new Request("http://mock.local", { method: "POST", headers: { "mock-signature": "t=1,v1=00" }, body: "{}" });
    expect(await p.handleWebhook(forged)).toEqual({ verified: false });
  });

  it("makes captions that fit the recording", () => {
    for (const d of [1, 9, 600]) {
      const cues = mockCues(d);
      expect(cues[0].start).toBe(0);
      expect(cues.at(-1)!.end).toBeCloseTo(d);
    }
  });
});

describe("which provider is used", () => {
  const keys = { MUX_TOKEN_ID: "a", MUX_TOKEN_SECRET: "b" };
  it.each([
    [{}, false, "mock"],
    [{}, true, "off"], // a live site with no keys never keeps videos on its own disk
    [keys, true, "mux"],
    [keys, false, "mux"],
    [{ VIDEO_PROVIDER: "mock" as const, ...keys }, true, "mock"],
    [{ VIDEO_PROVIDER: "mux" as const }, false, "off"],
  ])("%j (production: %s) is %s", (env, production, expected) => {
    expect(videoMode(env, production)).toBe(expected);
  });
});
