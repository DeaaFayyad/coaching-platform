import { describe, expect, it } from "vitest";
import { canNudge, clipWindow, isComplete, resumeAt, totalWatched, WatchTracker } from "./progress";
import { parseStoryboard, tileAt } from "./storyboard";

describe("watch progress", () => {
  const play = (tracker: WatchTracker, from: number, to: number, step = 0.25) => {
    tracker.jump();
    for (let t = from; t <= to + 1e-9; t += step) tracker.tick(t);
  };
  it("counts what was played once, however often", () => {
    const tracker = new WatchTracker();
    play(tracker, 0, 10);
    play(tracker, 5, 15);
    expect(tracker.seconds).toBeCloseTo(15);
  });
  it("does not count jumping ahead", () => {
    const tracker = new WatchTracker();
    tracker.tick(0);
    tracker.tick(1);
    tracker.tick(90);
    tracker.tick(91);
    expect(tracker.seconds).toBeCloseTo(2);
  });
  it("keeps up at double speed", () => {
    const tracker = new WatchTracker();
    play(tracker, 0, 20, 0.5);
    expect(tracker.seconds).toBeCloseTo(20);
  });
  it("adds earlier visits, caps at the length and calls 90% finished", () => {
    expect(totalWatched(50, 60, 100)).toBe(100);
    expect(isComplete(89, 100)).toBe(false);
    expect(isComplete(90, 100)).toBe(true);
    expect(isComplete(0, 0)).toBe(false);
  });
  it("offers a nudge only after two days unwatched", () => {
    const now = new Date("2026-12-11T00:00:00Z");
    expect(canNudge("2026-12-09T00:00:00Z", false, now)).toBe(true);
    expect(canNudge("2026-12-09T01:00:00Z", false, now)).toBe(false);
    expect(canNudge("2026-12-01T00:00:00Z", true, now)).toBe(false);
    expect(canNudge(null, false, now)).toBe(false);
  });
  it("resumes in the middle only", () => {
    expect([resumeAt(3, 100), resumeAt(42, 100), resumeAt(97, 100)]).toEqual([0, 42, 0]);
  });
  it("reads a trimmed window from the address", () => {
    expect(clipWindow("/m?token=a#t=5,25")).toEqual({ from: 5, to: 25 });
    expect(clipWindow("/m?token=a#t=5")).toEqual({ from: 5, to: null });
    expect(clipWindow("/m?token=a")).toEqual({ from: 0, to: null });
  });
});

describe("timeline pictures", () => {
  const vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nhttps://image.mux.com/x/storyboard.jpg?token=t#xywh=0,0,256,160\n\n00:00:05.000 --> 00:00:10.000\nhttps://image.mux.com/x/storyboard.jpg?token=t#xywh=256,0,256,160\n\n00:00:10.000 --> 00:00:15.000\nnot-a-url#xywh=1,1,1,1\n";
  it("finds the tile for a moment, and ignores anything that isn't an https picture", () => {
    const tiles = parseStoryboard(vtt);
    expect(tiles).toHaveLength(2);
    expect(tileAt(tiles, 7)).toMatchObject({ x: 256, width: 256 });
    expect(tileAt(tiles, 400)).toMatchObject({ x: 256 });
    expect(tileAt([], 1)).toBeNull();
  });
});
