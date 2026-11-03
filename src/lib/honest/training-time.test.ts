import { describe, expect, it } from "vitest";
import { clockLabel, localMinutes, shouldNudgeTraining, usualTrainingMinutes } from "./training-time";

const TZ = "Australia/Sydney";
// 2026-11-03 is in daylight saving (UTC+11).
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 3, hh - 11, mm));
// (November has no clock change, so a start time reads the same on every day.)
const day = (n: number, hh: number, mm = 0) => new Date(Date.UTC(2026, 10, n, hh - 11, mm));

describe("local time", () => {
  it("reads the minute of the day in the person's own time zone", () => {
    expect(localMinutes(at(18, 30), TZ)).toBe(18 * 60 + 30);
    expect(localMinutes(at(0, 5), TZ)).toBe(5);
    expect(localMinutes("2026-11-03T08:00:00Z", TZ)).toBe(19 * 60);
  });
});

describe("a usual training time", () => {
  it("is the middle start time when most sessions are close to it, rounded to five minutes", () => {
    const starts = [day(1, 18, 2), day(3, 18, 12), day(6, 17, 55), day(8, 18, 40), day(10, 18, 8)];
    expect(usualTrainingMinutes(starts, TZ)).toBe(18 * 60 + 10);
  });

  it("needs at least four sessions", () => {
    expect(usualTrainingMinutes([day(1, 18), day(3, 18), day(5, 18)], TZ)).toBeNull();
  });

  it("is none when the times are all over the place", () => {
    expect(usualTrainingMinutes([day(1, 6), day(2, 12), day(3, 18), day(4, 20), day(5, 9)], TZ)).toBeNull();
  });

  it("copes with a few odd ones out as long as most are regular", () => {
    expect(usualTrainingMinutes([day(1, 7), day(2, 7, 10), day(3, 6, 55), day(4, 7, 5), day(5, 16), day(6, 7, 20)], TZ)).toBe(7 * 60 + 10);
  });
});

describe("the nudge", () => {
  const base = { timeZone: TZ, usualMinutes: 18 * 60, enabled: true, trainedToday: false, sentToday: false };

  it("goes out in the half hour before the usual time, and not before or after", () => {
    expect(shouldNudgeTraining({ ...base, now: at(17, 29) })).toBe(false);
    expect(shouldNudgeTraining({ ...base, now: at(17, 30) })).toBe(true);
    expect(shouldNudgeTraining({ ...base, now: at(17, 59) })).toBe(true);
    expect(shouldNudgeTraining({ ...base, now: at(18, 0) })).toBe(false);
  });

  it("only for someone who opted in, has a usual time, hasn't trained and hasn't been nudged today", () => {
    const now = at(17, 45);
    expect(shouldNudgeTraining({ ...base, now, enabled: false })).toBe(false);
    expect(shouldNudgeTraining({ ...base, now, usualMinutes: null })).toBe(false);
    expect(shouldNudgeTraining({ ...base, now, trainedToday: true })).toBe(false);
    expect(shouldNudgeTraining({ ...base, now, sentToday: true })).toBe(false);
  });

  it("never at night, even for a very early or very late usual time", () => {
    expect(shouldNudgeTraining({ ...base, usualMinutes: 5 * 60 + 40, now: at(5, 20) })).toBe(false);
    expect(shouldNudgeTraining({ ...base, usualMinutes: 6 * 60 + 15, now: at(6, 0) })).toBe(true);
    expect(shouldNudgeTraining({ ...base, usualMinutes: 21 * 60 + 15, now: at(21, 0) })).toBe(false);
    expect(shouldNudgeTraining({ ...base, usualMinutes: 20 * 60 + 40, now: at(20, 30) })).toBe(true);
  });
});

describe("the time in words", () => {
  it("is a plain clock", () => {
    expect([0, 6 * 60 + 5, 12 * 60, 18 * 60 + 30].map(clockLabel)).toEqual(["12:00 am", "6:05 am", "12:00 pm", "6:30 pm"]);
  });
});
