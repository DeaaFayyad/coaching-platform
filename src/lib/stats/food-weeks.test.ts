import { describe, expect, it } from "vitest";
import { foodWeeksFrom } from "./food-weeks";

const targets = [{ dayType: "training" as const, effectiveFrom: "2026-01-01", kcal: 2000, proteinG: 120, carbsG: 220, fatG: 60, fibreG: null, waterMl: null }];
const day = (log_date: string, kcal: number) => ({ log_date, entry_count: 4, kcal, protein_g: 120, carbs_g: 220, fat_g: 60 });

describe("foodWeeksFrom", () => {
  it("counts the days logged in each week, ending with the current one (up to today)", () => {
    const out = foodWeeksFrom({ totals: [day("2026-10-26", 2000), day("2026-10-27", 2000), day("2026-11-02", 2000), day("2026-11-03", 2000), day("2026-11-04", 2000)], targetRows: targets, programWeekdays: [], sessionDates: [], today: "2026-11-04", weeks: 3 });
    expect(out.map((w) => [w.weekStart, w.daysLogged])).toEqual([["2026-10-19", 0], ["2026-10-26", 2], ["2026-11-02", 3]]);
  });

  it("scores logged days against the targets, and says nothing about a week with no logging", () => {
    const out = foodWeeksFrom({ totals: [day("2026-11-02", 2000)], targetRows: targets, programWeekdays: [], sessionDates: [], today: "2026-11-04", weeks: 2 });
    expect(out[1].adherencePct).toBe(100);
    expect(out[0].adherencePct).toBeNull();
  });

  it("does not count a day with a token entry as logged", () => {
    const out = foodWeeksFrom({ totals: [{ log_date: "2026-11-03", entry_count: 1, kcal: 20, protein_g: 0, carbs_g: 5, fat_g: 0 }], targetRows: targets, programWeekdays: [], sessionDates: [], today: "2026-11-04", weeks: 1 });
    expect(out[0].daysLogged).toBe(0);
  });

  it("has no adherence without targets but still counts the days", () => {
    const out = foodWeeksFrom({ totals: [day("2026-11-03", 2000)], targetRows: [], programWeekdays: [], sessionDates: [], today: "2026-11-04", weeks: 1 });
    expect(out[0]).toEqual({ weekStart: "2026-11-02", daysLogged: 1, adherencePct: null });
  });
});
