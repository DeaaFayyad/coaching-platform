import { describe, expect, it } from "vitest";
import { MEDIA_LIMITS } from "@/lib/config";
import { MAX_ATTEMPTS, UploadError, UploadQueue, backoffMs, fail, nextToUpload, nextWakeAt, type QueueDeps, type QueueItem } from "./queue";
import { checkMedia, extFor, isMediaPathFor, kindOf, mediaPath, thumbPath } from "./rules";

const CLIENT = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
const MEDIA = "33333333-3333-4333-8333-333333333333";

describe("what media is allowed", () => {
  it("knows photos and videos, and nothing else", () => {
    expect(kindOf("image/jpeg")).toBe("photo");
    expect(kindOf("video/quicktime")).toBe("video");
    for (const bad of ["image/svg+xml", "image/gif", "application/pdf", "text/html", "video/x-msvideo", ""]) expect(kindOf(bad), bad).toBeNull();
    expect(extFor("video/mp4")).toBe("mp4");
    expect(extFor("image/svg+xml")).toBeNull();
  });

  it("limits a video's length and size from config", () => {
    expect(MEDIA_LIMITS.maxVideoSeconds).toBe(60);
    expect(MEDIA_LIMITS.maxVideoBytes).toBe(100 * 1024 * 1024);
    expect(checkMedia({ type: "video/mp4", size: 20_000_000 }, 45)).toEqual({ ok: true, kind: "video" });
    expect(checkMedia({ type: "video/mp4", size: 20_000_000 }, 61)).toMatchObject({ ok: false, reason: expect.stringContaining("60 seconds") });
    expect(checkMedia({ type: "video/mp4", size: 101 * 1024 * 1024 }, 30)).toMatchObject({ ok: false, reason: expect.stringContaining("100 MB") });
    // A length the browser couldn't read is allowed through to the server's own limits.
    expect(checkMedia({ type: "video/mp4", size: 1000 }, null).ok).toBe(true);
  });

  it("limits a photo's size, and refuses files that are empty or the wrong kind", () => {
    expect(checkMedia({ type: "image/jpeg", size: 4_000_000 }).ok).toBe(true);
    expect(checkMedia({ type: "image/jpeg", size: MEDIA_LIMITS.maxPhotoInputBytes + 1 }).ok).toBe(false);
    expect(checkMedia({ type: "image/jpeg", size: 0 })).toMatchObject({ ok: false, reason: expect.stringContaining("empty") });
    expect(checkMedia({ type: "application/zip", size: 1000 })).toMatchObject({ ok: false, reason: expect.stringContaining("isn't supported") });
  });

  it("puts every file in the client's own folder, in a path the server will recognise", () => {
    const p = mediaPath(CLIENT, SESSION, MEDIA, "video/mp4");
    expect(p).toBe(`${CLIENT}/${SESSION}/${MEDIA}.mp4`);
    expect(mediaPath(CLIENT, SESSION, MEDIA, "image/svg+xml")).toBeNull();
    expect(isMediaPathFor(CLIENT, SESSION, p as string)).toBe(true);
    expect(isMediaPathFor(CLIENT, SESSION, thumbPath(CLIENT, SESSION, MEDIA))).toBe(true);
  });

  it("refuses paths that are somebody else's, or not the shape we make", () => {
    const other = "99999999-9999-4999-8999-999999999999";
    for (const bad of [`${other}/${SESSION}/${MEDIA}.mp4`, `${CLIENT}/${other}/${MEDIA}.mp4`, `${CLIENT}/${SESSION}/../${MEDIA}.mp4`, `${CLIENT}/${SESSION}/${MEDIA}.exe`, `${CLIENT}/${SESSION}/x.mp4`, `${CLIENT}/${MEDIA}.mp4`, `${CLIENT}x/${SESSION}/${MEDIA}.mp4`]) {
      expect(isMediaPathFor(CLIENT, SESSION, bad), bad).toBe(false);
    }
  });
});

const item = (id: string, patch: Partial<QueueItem> = {}): QueueItem => ({ id, sessionId: SESSION, exerciseId: null, setNumber: null, kind: "video", mime: "video/mp4", bytes: 1000, durationSeconds: 10, caption: "", status: "queued", progress: 0, attempts: 0, nextTryAt: 0, error: null, createdAt: Number(id.replace(/\D/g, "") || 0), ...patch });

describe("the upload queue's rules", () => {
  it("sends the oldest due item, one at a time", () => {
    expect(nextToUpload([item("m2"), item("m1")], 0)?.id).toBe("m1");
    expect(nextToUpload([item("m1", { status: "uploading" }), item("m2")], 0)).toBeNull();
    expect(nextToUpload([item("m1", { status: "done" })], 0)).toBeNull();
  });
  it("waits out a failure with growing delays, and gives up after a few tries", () => {
    expect(backoffMs(1)).toBe(4000);
    expect(backoffMs(2)).toBe(8000);
    expect(backoffMs(3)).toBe(16000);
    expect(backoffMs(20)).toBe(5 * 60_000);
    const failed = fail(item("m1"), 1000, "No signal");
    expect(failed).toMatchObject({ status: "failed", attempts: 1, nextTryAt: 5000, error: "No signal" });
    expect(nextToUpload([failed], 4999)).toBeNull();
    expect(nextToUpload([failed], 5000)?.id).toBe("m1");
    expect(nextWakeAt([failed])).toBe(5000);
    expect(nextToUpload([{ ...failed, attempts: MAX_ATTEMPTS }], 1e9)).toBeNull();
    expect(nextWakeAt([{ ...failed, attempts: MAX_ATTEMPTS }])).toBeNull();
  });
  it("a failure that can't be fixed by trying again stops at once", () => {
    expect(fail(item("m1"), 0, "Too big", false).attempts).toBe(MAX_ATTEMPTS);
  });
});

function harness(online = true) {
  const stored = new Map<string, QueueItem>();
  const sent: string[] = [];
  let clock = 0;
  const state = { online, failNext: 0, retryable: true, seen: [] as QueueItem[][], progressAt: 0.5 };
  const deps: QueueDeps = {
    load: async () => [...stored.values()],
    save: async (i) => void stored.set(i.id, i),
    remove: async (id) => void stored.delete(id),
    upload: async (i, onProgress) => {
      onProgress(state.progressAt);
      if (state.failNext > 0) {
        state.failNext -= 1;
        throw new UploadError("Connection lost", state.retryable);
      }
      sent.push(i.id);
    },
    isOnline: () => state.online,
    now: () => clock,
    onChange: (items) => void state.seen.push(items.map((x) => ({ ...x }))),
  };
  return { q: new UploadQueue(deps), stored, sent, state, tick: (ms: number) => void (clock += ms) };
}

describe("the upload queue", () => {
  it("uploads in order, reports progress, and forgets what has finished", async () => {
    const h = harness();
    await h.q.init();
    await h.q.add(item("m1"));
    await h.q.add(item("m2"));
    await h.q.process();
    expect(h.sent).toEqual(["m1", "m2"]);
    expect(h.q.list().every((i) => i.status === "done")).toBe(true);
    expect(h.stored.size).toBe(0);
    expect(h.state.seen.some((snap) => snap.some((i) => i.status === "uploading" && i.progress === 0.5))).toBe(true);
  });

  it("queues offline, keeps the file on the device, and sends it when the connection returns", async () => {
    const h = harness(false);
    await h.q.init();
    await h.q.add(item("m1"));
    await h.q.process();
    expect(h.sent).toEqual([]);
    expect(h.stored.has("m1")).toBe(true);
    h.state.online = true;
    await h.q.process();
    expect(h.sent).toEqual(["m1"]);
    expect(h.stored.size).toBe(0);
  });

  it("retries a failure after its delay, and succeeds", async () => {
    const h = harness();
    await h.q.init();
    await h.q.add(item("m1"));
    h.state.failNext = 1;
    await h.q.process();
    expect(h.q.list()[0]).toMatchObject({ status: "failed", attempts: 1, error: "Connection lost" });
    expect(h.stored.get("m1")?.status).toBe("failed");
    await h.q.process();
    expect(h.sent).toEqual([]); // still waiting
    h.tick(5000);
    await h.q.process();
    expect(h.sent).toEqual(["m1"]);
  });

  it("lets a person retry straight away, or discard", async () => {
    const h = harness();
    await h.q.init();
    await h.q.add(item("m1"));
    await h.q.add(item("m2"));
    h.state.failNext = 1;
    await h.q.process();
    // m1 failed, m2 went through
    expect(h.sent).toEqual(["m2"]);
    await h.q.retry("m1");
    await h.q.process();
    expect(h.sent).toEqual(["m2", "m1"]);
    await h.q.add(item("m3", { createdAt: 9 }));
    await h.q.discard("m3");
    expect(h.q.list().find((i) => i.id === "m3")).toBeUndefined();
    expect(h.stored.has("m3")).toBe(false);
  });

  it("does not keep trying something that can never work", async () => {
    const h = harness();
    await h.q.init();
    await h.q.add(item("m1"));
    h.state.failNext = 1;
    h.state.retryable = false;
    await h.q.process();
    h.tick(1e9);
    await h.q.process();
    expect(h.sent).toEqual([]);
    expect(h.q.list()[0].attempts).toBe(MAX_ATTEMPTS);
  });

  it("an upload interrupted by closing the page starts again next time", async () => {
    const h = harness();
    h.stored.set("m1", item("m1", { status: "uploading", progress: 0.7 }));
    await h.q.init();
    expect(h.q.list()[0]).toMatchObject({ status: "queued", progress: 0 });
    await h.q.process();
    expect(h.sent).toEqual(["m1"]);
  });

  it("two calls at once do not send the same file twice", async () => {
    const h = harness();
    await h.q.init();
    await h.q.add(item("m1"));
    await Promise.all([h.q.process(), h.q.process()]);
    expect(h.sent).toEqual(["m1"]);
  });
});
