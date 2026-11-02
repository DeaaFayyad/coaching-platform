import { describe, expect, it } from "vitest";
import { weekdayMon0 } from "@/lib/format/au";
import { digestSendWarnings, digestWeekFor, fallbackDigestText, isQuietWeek, type DigestStats } from "./types";

const stats = (over: Partial<DigestStats> = {}): DigestStats => ({ weekStart: "2026-10-26", sessionsCompleted: 3, sessionsPlanned: 4, daysLogged: 6, adherencePct: 82, weightChangeKg: -0.4, checkIn: "submitted", ...over });

describe("digestWeekFor", () => {
  it("is the Monday of the previous full week, whatever day it is today", () => {
    // 2026-11-02 is a Monday.
    expect(digestWeekFor("2026-11-02")).toBe("2026-10-26");
    expect(digestWeekFor("2026-11-04")).toBe("2026-10-26");
    expect(digestWeekFor("2026-11-08")).toBe("2026-10-26"); // Sunday
    expect(digestWeekFor("2026-11-09")).toBe("2026-11-02");
    for (const d of ["2026-11-02", "2026-11-05", "2026-11-08", "2027-01-01"]) expect(weekdayMon0(digestWeekFor(d))).toBe(0);
  });
});

describe("fallbackDigestText (no AI)", () => {
  it("is built only from the stats", () => {
    const t = fallbackDigestText(stats());
    expect(t.headline).toBe("Your week at a glance");
    expect(t.wins).toEqual(["Completed 3 of 4 planned sessions", "Logged your food on 6 days", "Sent your weekly check-in"]);
    expect(t.focus).toEqual([]);
  });
  it("copes without a plan, with one session, and with nothing to celebrate", () => {
    expect(fallbackDigestText(stats({ sessionsPlanned: null, sessionsCompleted: 1, daysLogged: 0, checkIn: "none" })).wins).toEqual(["Completed 1 session"]);
    expect(fallbackDigestText(stats({ sessionsCompleted: 0, daysLogged: 2, checkIn: "missed" })).wins).toEqual([]);
  });
  it("never states a number that isn't in the stats", () => {
    const text = JSON.stringify(fallbackDigestText(stats()));
    for (const n of text.match(/\d+/g) ?? []) expect(JSON.stringify(stats())).toContain(n);
  });
});

describe("isQuietWeek", () => {
  it("is true only when there is nothing at all to report", () => {
    expect(isQuietWeek(stats({ sessionsCompleted: 0, daysLogged: 0, checkIn: "none" }))).toBe(true);
    expect(isQuietWeek(stats({ sessionsCompleted: 0, daysLogged: 0, checkIn: "missed" }))).toBe(true);
    expect(isQuietWeek(stats({ sessionsCompleted: 0, daysLogged: 0, checkIn: "submitted" }))).toBe(false);
    expect(isQuietWeek(stats({ sessionsCompleted: 1, daysLogged: 0, checkIn: "none" }))).toBe(false);
  });
});

describe("digestSendWarnings", () => {
  const busy = { sessionsCompleted: 3, sessionsPlanned: 4, daysLogged: 6, adherencePct: 88, weightChangeKg: -0.4, checkIn: "submitted" as const };
  const quiet = { sessionsCompleted: 0, sessionsPlanned: 4, daysLogged: 0, adherencePct: null, weightChangeKg: null, checkIn: "none" as const };

  it("has nothing to say about a summary with words and a normal week", () => {
    expect(digestSendWarnings({ headline: "Solid week", wins: ["3 sessions"], focus: [] }, busy)).toEqual([]);
    expect(digestSendWarnings({ headline: "Solid week", wins: [], focus: ["Sleep"] }, busy)).toEqual([]);
  });

  it("flags a summary with no message, even in a good week", () => {
    const w = digestSendWarnings({ headline: "Your week at a glance", wins: [], focus: [] }, busy);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/only the numbers/);
  });

  it("flags a quiet week of zeros, kindly, and says both things when the summary is also empty", () => {
    const w = digestSendWarnings({ headline: "x", wins: [], focus: [] }, quiet);
    expect(w).toHaveLength(2);
    expect(w[1]).toMatch(/personal message/);
    expect(w.join(" ")).not.toMatch(/failed|poor|bad|lazy|disappoint/i);
  });

  it("treats a quiet week with a written message as worth a second look, but not as empty", () => {
    const w = digestSendWarnings({ headline: "Thinking of you", wins: ["Great to hear from you"], focus: [] }, quiet);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/quiet week/);
  });
});
