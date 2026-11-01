import { describe, expect, it } from "vitest";
import { completionGrid, completionRate, currentStreak, longestStreak, meetsTarget, type HabitDef } from "./streak";

const steps: HabitDef = { kind: "steps", target: 10000 };
const check: HabitDef = { kind: "custom_check", target: null };
const log = (date: string, value: number) => ({ date, value });

describe("meetsTarget", () => {
  it("needs the target for measured habits and any tick for check habits", () => {
    expect(meetsTarget(steps, 10000)).toBe(true);
    expect(meetsTarget(steps, 9999)).toBe(false);
    expect(meetsTarget(check, 1)).toBe(true);
    expect(meetsTarget(check, 0)).toBe(false);
    expect(meetsTarget({ kind: "custom_count", target: null }, 3)).toBe(true);
  });
});

describe("currentStreak", () => {
  it("counts consecutive days ending today", () => {
    const logs = [log("2026-11-01", 11000), log("2026-11-02", 12000), log("2026-11-03", 10500)];
    expect(currentStreak(logs, steps, "2026-11-03")).toBe(3);
  });

  it("keeps the streak alive while today is still to do", () => {
    const logs = [log("2026-11-01", 11000), log("2026-11-02", 12000)];
    expect(currentStreak(logs, steps, "2026-11-03")).toBe(2);
    // ... and today's partial progress doesn't break or add to it.
    expect(currentStreak([...logs, log("2026-11-03", 4000)], steps, "2026-11-03")).toBe(2);
  });

  it("is broken by a missed or under-target day", () => {
    expect(currentStreak([log("2026-11-01", 11000), log("2026-11-02", 3000), log("2026-11-03", 12000)], steps, "2026-11-03")).toBe(1);
    expect(currentStreak([log("2026-11-01", 11000)], steps, "2026-11-04")).toBe(0);
  });

  it("is zero with no logs and handles tick habits", () => {
    expect(currentStreak([], steps, "2026-11-03")).toBe(0);
    expect(currentStreak([log("2026-11-02", 1), log("2026-11-03", 1)], check, "2026-11-03")).toBe(2);
  });

  it("crosses month boundaries", () => {
    expect(currentStreak([log("2026-10-30", 1), log("2026-10-31", 1), log("2026-11-01", 1)], check, "2026-11-01")).toBe(3);
  });
});

describe("longestStreak", () => {
  it("finds the best run, not just the current one", () => {
    const logs = [log("2026-10-01", 1), log("2026-10-02", 1), log("2026-10-03", 1), log("2026-10-05", 1), log("2026-10-06", 1)];
    expect(longestStreak(logs, check)).toBe(3);
    expect(longestStreak([], check)).toBe(0);
  });
});

describe("completionGrid and completionRate", () => {
  it("lays out the last week oldest first", () => {
    const logs = [log("2026-11-01", 11000), log("2026-11-03", 5000), log("2026-11-04", 10000)];
    const grid = completionGrid(logs, steps, "2026-11-04", 4);
    expect(grid.map((g) => [g.date, g.value, g.met])).toEqual([
      ["2026-11-01", 11000, true],
      ["2026-11-02", null, false],
      ["2026-11-03", 5000, false],
      ["2026-11-04", 10000, true],
    ]);
    expect(completionRate(logs, steps, "2026-11-04", 4)).toBe(0.5);
  });
});
