import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/format/au";
import { streakFrom } from "@/lib/stats/consistency";
import { completionGrid, completionRate, daysMetLastSeven, habitWeeks, meetsTarget, type HabitDef } from "./streak";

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

describe("weekly habit consistency (replaces the daily streak)", () => {
  // 2026-11-04 is a Wednesday; weeks start Monday.
  const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => log(addDays(from, i), 11000));

  it("counts a week as good at 5 of 7 days, and a missed day never zeroes anything", () => {
    const logs = [...days("2026-10-12", 5), ...days("2026-10-19", 5), ...days("2026-10-26", 6)];
    const results = habitWeeks(logs, steps, "2026-11-04", 4);
    expect(results.map((r) => r.state)).toEqual(["hit", "hit", "hit", "current"]);
    expect(streakFrom(results).weeks).toBe(3);
  });

  it("forgives one short week in four instead of resetting", () => {
    const logs = [...days("2026-10-12", 6), ...days("2026-10-19", 2), ...days("2026-10-26", 6)];
    const results = habitWeeks(logs, steps, "2026-11-04", 4);
    expect(results.map((r) => r.state)).toEqual(["hit", "forgiven", "hit", "current"]);
    expect(streakFrom(results).weeks).toBe(2);
  });

  it("a habit with no logs at all is simply zero good weeks, with nothing marked as lost", () => {
    const results = habitWeeks([], steps, "2026-11-04", 6);
    expect(streakFrom(results).weeks).toBe(0);
    expect(JSON.stringify(results)).not.toMatch(/broke|lost|reset|fail/i);
  });

  it("counts the days met in the last seven", () => {
    expect(daysMetLastSeven([log("2026-11-04", 11000), log("2026-11-02", 3000), log("2026-10-29", 12000), log("2026-10-27", 12000)], steps, "2026-11-04")).toBe(2);
  });

  it("treats a tick-box habit and a count habit by the same weekly rule", () => {
    const ticks = Array.from({ length: 5 }, (_, i) => log(addDays("2026-10-26", i), 1));
    expect(habitWeeks(ticks, check, "2026-11-04", 2)[0].state).toBe("hit");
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
