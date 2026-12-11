import { describe, expect, it } from "vitest";
import { VIDEO_LIMITS } from "@/lib/config";
import { checkUpload, maxSeconds, type UploadRequest } from "./rules";
import { nextStep, pendingTrim, type VideoState } from "./state";
import type { ProviderAsset } from "./types";

const video = (v: Partial<VideoState> = {}): VideoState => ({ status: "processing", kind: "coach_review", publishWhenReady: false, trimStartS: null, trimEndS: null, ...v });
const asset = (a: Partial<ProviderAsset> = {}): ProviderAsset => ({ assetId: "a", status: "ready", playbackId: "p", durationS: 100, textTrack: null, ...a });

describe("what happens next to a video", () => {
  it("follows the provider, and publishes only if asked", () => {
    expect(nextStep(video({ status: "uploading" }), asset({ status: "preparing" }))).toEqual({ do: "set", status: "processing" });
    expect(nextStep(video(), asset({ status: "preparing" }))).toEqual({ do: "nothing" });
    expect(nextStep(video(), asset())).toEqual({ do: "set", status: "ready", durationS: 100 });
    expect(nextStep(video({ publishWhenReady: true }), asset())).toEqual({ do: "set", status: "published", durationS: 100 });
    expect(nextStep(video({ status: "ready", publishWhenReady: true }), asset())).toEqual({ do: "set", status: "published", durationS: 100 });
    expect(nextStep(video(), asset({ status: "errored" }))).toEqual({ do: "set", status: "failed", errorCode: "processing_failed" });
  });
  it("does nothing a second time, and nothing to drafts, failures and deletions", () => {
    for (const status of ["ready", "published"] as const) expect(nextStep(video({ status }), asset())).toEqual({ do: "nothing" });
    for (const status of ["draft", "recording", "failed", "deleted"] as const) expect(nextStep(video({ status }), asset())).toEqual({ do: "nothing" });
    expect(nextStep(video(), null)).toEqual({ do: "nothing" });
    expect(nextStep(video({ status: "published" }), asset({ status: "errored" }))).toEqual({ do: "nothing" });
  });
  it("trims before publishing, never after", () => {
    expect(nextStep(video({ trimStartS: 5, publishWhenReady: true }), asset())).toEqual({ do: "trim", startS: 5, endS: null });
    expect(nextStep(video({ status: "ready", trimEndS: 60 }), asset())).toEqual({ do: "trim", startS: 0, endS: 60 });
    expect(nextStep(video({ status: "published", trimStartS: 5 }), asset())).toEqual({ do: "nothing" });
  });
  it("ignores a trim that wouldn't cut anything, or would cut everything", () => {
    expect(pendingTrim({ trimStartS: 0.2, trimEndS: 99.8 }, 100)).toBeNull();
    expect(pendingTrim({ trimStartS: 50, trimEndS: 50.5 }, 100)).toBeNull();
    expect(pendingTrim({ trimStartS: null, trimEndS: null }, 100)).toBeNull();
  });
  it("fails a recording longer than its kind allows", () => {
    const long = asset({ durationS: VIDEO_LIMITS.maxReplySeconds + VIDEO_LIMITS.graceSeconds + 1 });
    expect(nextStep(video({ kind: "client_reply" }), long)).toEqual({ do: "set", status: "failed", errorCode: "too_long" });
    expect(nextStep(video(), long)).toMatchObject({ status: "ready" });
  });
});

describe("what may be uploaded", () => {
  const ok: UploadRequest = { kind: "coach_review", media: "video", mimeType: "video/webm;codecs=vp9,opus", bytes: 1000, durationS: 60 };
  const none = { uploadsLastHour: 0, uploadsLastDay: 0, minutesThisMonth: 0 };

  it("allows a normal recording and a voice note", () => {
    expect(checkUpload(ok, none)).toEqual({ ok: true });
    expect(checkUpload({ ...ok, kind: "client_reply", media: "audio", mimeType: "audio/mp4" }, none)).toEqual({ ok: true });
    expect([maxSeconds("coach_review"), maxSeconds("client_reply")]).toEqual([1200, 120]);
  });
  it.each([
    ["a file that isn't a recording", { mimeType: "text/html" }, none, /isn't supported/],
    ["sound sent as video", { mimeType: "audio/webm" }, none, /isn't supported/],
    ["an empty one", { bytes: 0 }, none, /empty/],
    ["one over the size limit", { bytes: VIDEO_LIMITS.maxBytes + 1 }, none, /too large/],
    ["a 21-minute review", { durationS: 21 * 60 }, none, /under 20 minutes/],
    ["a 3-minute reply", { kind: "client_reply" as const, durationS: 180 }, none, /under 2 minutes/],
    ["the 21st upload in an hour", {}, { ...none, uploadsLastHour: 20 }, /in an hour/],
    ["the 61st in a day", {}, { ...none, uploadsLastDay: 60 }, /today's/],
    ["one past the month's minutes", {}, { ...none, minutesThisMonth: VIDEO_LIMITS.monthlyMinutesPerCoach - 0.5 }, /used up/],
    ["a reply when the coach's minutes are gone", { kind: "client_reply" as const }, { ...none, minutesThisMonth: 600 }, /send a message/],
  ])("refuses %s", (_label, change, usage, message) => {
    const result = checkUpload({ ...ok, ...change }, usage);
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(message) });
  });
});
