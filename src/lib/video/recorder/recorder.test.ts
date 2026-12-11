import { describe, expect, it, vi } from "vitest";
import { chapterAfterTrim, chaptersFromMarks } from "./chapters";
import { bubbleAtCorner, canCaptureScreen, captureProblem, clampBubble, pickMimeType, Stopwatch } from "./formats";
import { pageAllowedWhileRecording, surfaceNeedsWarning } from "./guard";
import { backoffMs, uploadInChunks, UploadFailed } from "./upload";

describe("choosing a format", () => {
  it("prefers MP4, then WebM VP9, then VP8", () => {
    expect(pickMimeType(() => true)).toMatch(/^video\/mp4/);
    expect(pickMimeType((t) => t.startsWith("video/webm"))).toBe("video/webm;codecs=vp9,opus");
    expect(pickMimeType((t) => t === "video/webm;codecs=vp8,opus")).toBe("video/webm;codecs=vp8,opus");
    expect(pickMimeType(() => false)).toBeNull();
    expect(pickMimeType(() => true, "audio")).toBe("audio/mp4");
  });
});

describe("screen capture availability", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
  it("is offered on desktop browsers only", () => {
    expect(canCaptureScreen({ userAgent: mac, hasDisplayMedia: true, maxTouchPoints: 0 })).toBe(true);
    expect(canCaptureScreen({ userAgent: mac, hasDisplayMedia: true, maxTouchPoints: 5 })).toBe(false); // an iPad
    expect(canCaptureScreen({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile", hasDisplayMedia: false, maxTouchPoints: 5 })).toBe(false);
    expect(canCaptureScreen({ userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome Mobile", hasDisplayMedia: true, maxTouchPoints: 5 })).toBe(false);
  });
  it("explains a refusal in words", () => {
    expect(captureProblem("NotAllowedError", "camera")).toMatch(/address bar/);
    expect(captureProblem("NotAllowedError", "screen")).toMatch(/camera only/);
    expect(captureProblem("NotFoundError", "microphone")).toMatch(/No microphone/);
    expect(captureProblem("NotReadableError", "camera")).toMatch(/Another app/);
  });
});

describe("the camera bubble and the clock", () => {
  it("stays inside the frame", () => {
    const aspect = 16 / 9;
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) {
      const b = bubbleAtCorner(corner, 0.26, aspect);
      expect(clampBubble(b, aspect)).toEqual(b);
    }
    const dragged = clampBubble({ x: -1, y: 4, size: 0.26 }, aspect);
    expect(dragged.x).toBeCloseTo(0.13 / aspect);
    expect(dragged.y).toBeCloseTo(0.87);
  });
  it("does not count pauses", () => {
    let t = 0;
    const clock = new Stopwatch(() => t);
    clock.start();
    t = 5000;
    clock.pause();
    t = 60_000;
    expect(clock.seconds).toBe(5);
    clock.start();
    t = 62_000;
    expect(clock.seconds).toBe(7);
    clock.reset();
    expect(clock.seconds).toBe(0);
  });
});

describe("the data guard", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  it("allows only this client's own pages", () => {
    for (const ok of [`/coach/clients/${me}`, `/coach/clients/${me}?tab=progress`, `/coach/clients/${me}/review?checkin=x`, `http://app.invalid/coach/clients/${me}/`]) {
      expect(pageAllowedWhileRecording(ok, me), ok).toBe(true);
    }
    for (const no of [`/coach/clients/${other}`, "/coach/clients", "/coach", "/coach/inbox", `/coach/inbox?client=${me}`, `/coach/messages?client=${me}`, "/coach/requests", `/coach/videos/${me}`, `/coach/clients/${me}x`, `https://elsewhere.example/coach/clients/${me}`, "/coach/clients/../inbox"]) {
      expect(pageAllowedWhileRecording(no, me), no).toBe(false);
    }
    expect(pageAllowedWhileRecording("/coach/clients/.*", ".*")).toBe(false);
  });
  it("warns about anything wider than a tab", () => {
    expect([surfaceNeedsWarning("monitor"), surfaceNeedsWarning("window"), surfaceNeedsWarning("browser"), surfaceNeedsWarning(null)]).toEqual([true, true, false, false]);
  });
});

describe("chapters", () => {
  it("orders, names and bounds the marks", () => {
    expect(
      chaptersFromMarks(
        [
          { atS: 42.9, label: " ", dataKind: "weight_trend" },
          { atS: 5.2, label: "Hello", dataKind: null },
          { atS: 42.1, label: "same second", dataKind: null },
          { atS: 900, label: "past the end", dataKind: null },
          { atS: 50, label: "", dataKind: null },
        ],
        60,
      ),
    ).toEqual([
      { start_s: 5, title: "Hello", data_ref: null },
      { start_s: 42, title: "same second", data_ref: null },
      { start_s: 50, title: "Moment 3", data_ref: null },
    ]);
  });
  it("moves with a trim", () => {
    expect(chapterAfterTrim(42, { startS: 10, endS: 50 })).toBe(32);
    expect(chapterAfterTrim(5, { startS: 10, endS: null })).toBe(0);
    expect(chapterAfterTrim(55, { startS: 10, endS: 50 })).toBeNull();
  });
});

describe("chunked upload", () => {
  const blob = new Blob([new Uint8Array(1000)]);
  const reply = (status: number, range?: string) => new Response(null, { status, headers: range ? { range } : {} });
  const run = (replies: (Response | Error)[]) => {
    const calls: string[] = [];
    const waits: number[] = [];
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      calls.push((init!.headers as Record<string, string>)["Content-Range"]);
      const next = replies.shift()!;
      if (next instanceof Error) throw next;
      return next;
    });
    const done = uploadInChunks({ url: "https://up.example/x", blob, chunkBytes: 400, fetch: send as unknown as typeof fetch, wait: async (ms) => void waits.push(ms), attempts: 3 });
    return { done, calls, waits };
  };

  it("sends the pieces in order and carries on from where the provider got to", async () => {
    const { done, calls } = run([reply(308, "bytes=0-299"), reply(308, "bytes=0-699"), reply(200)]);
    await done;
    expect(calls).toEqual(["bytes 0-399/1000", "bytes 300-699/1000", "bytes 700-999/1000"]);
  });
  it("retries a dropped connection and a server error, waiting longer each time", async () => {
    const { done, calls, waits } = run([new Error("offline"), reply(503), reply(308, "bytes=0-399"), reply(308, "bytes=0-799"), reply(201)]);
    await done;
    expect(calls.slice(0, 3)).toEqual(["bytes 0-399/1000", "bytes 0-399/1000", "bytes 0-399/1000"]);
    expect(waits).toEqual([1000, 2000]);
    expect(backoffMs(10)).toBe(30_000);
  });
  it("gives up after enough tries, and at once when refused", async () => {
    await expect(run([new Error("a"), new Error("b"), new Error("c")]).done).rejects.toMatchObject({ reason: "network" });
    await expect(run([reply(403)]).done).rejects.toMatchObject({ reason: "rejected", status: 403 });
  });
  it("stops when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(uploadInChunks({ url: "u", blob, chunkBytes: 400, signal: controller.signal })).rejects.toBeInstanceOf(UploadFailed);
  });
});
