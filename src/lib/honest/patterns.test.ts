import { describe, expect, it } from "vitest";
import { detectPatterns, selfVsData, topReasons, type WeekLog } from "./patterns";

// 2026-11-02 is a Monday.
const log = (date: string, training: WeekLog["training"], nutrition: WeekLog["nutrition"], reasons: WeekLog["reasons"] = []): WeekLog => ({ date, training, nutrition, reasons });

describe("patterns the rules find", () => {
  it("finds nothing in a good week, and nothing from a single hard day", () => {
    expect(detectPatterns([log("2026-11-02", "on_plan", "on_plan"), log("2026-11-03", "mostly", "on_plan"), log("2026-11-04", "off", "on_plan", ["busy"])])).toEqual([]);
  });

  it("names stress only when it keeps coming up, with counts and not blame", () => {
    const logs = [log("2026-11-02", "off", null, ["stress"]), log("2026-11-03", "mostly", "mostly", ["stress"]), log("2026-11-04", "on_plan", "on_plan"), log("2026-11-05", null, "off", ["stress", "poor_sleep"])];
    const p = detectPatterns(logs);
    expect(p.find((x) => x.id === "stress")?.summary).toBe("Stress was named on 3 of 4 logs.");
    expect(p.find((x) => x.id === "poor_sleep")).toBeUndefined(); // one off day with poor sleep is not a pattern
  });

  it("links poor sleep to off days only when it happens twice or more", () => {
    const p = detectPatterns([log("2026-11-02", "off", null, ["poor_sleep"]), log("2026-11-03", null, "off", ["poor_sleep"]), log("2026-11-04", "on_plan", "on_plan")]);
    expect(p.find((x) => x.id === "poor_sleep")?.summary).toBe("Poor sleep came with 2 of the 2 off days.");
  });

  it("spots off days that cluster at weekends", () => {
    const p = detectPatterns([log("2026-10-31", "off", null), log("2026-11-01", null, "off"), log("2026-11-03", "off", null), log("2026-11-04", "on_plan", "on_plan")]);
    expect(p.find((x) => x.id === "weekend_off")?.summary).toBe("Off days cluster at weekends (2 of 3).");
    // spread through the week: no cluster
    expect(detectPatterns([log("2026-10-31", "off", null), log("2026-11-02", "off", null), log("2026-11-03", "off", null), log("2026-11-04", "off", null)]).find((x) => x.id === "weekend_off")).toBeUndefined();
  });

  it("notices a run of three or more off days in a row, and names the dates", () => {
    const p = detectPatterns([log("2026-11-02", "off", null), log("2026-11-03", null, "off"), log("2026-11-04", "off", "off"), log("2026-11-06", "off", null)]);
    expect(p.find((x) => x.id === "run_of_off_days")?.summary).toBe("3 off days in a row (Mon 02/11 to Wed 04/11).");
    expect(detectPatterns([log("2026-11-02", "off", null), log("2026-11-03", "off", null), log("2026-11-05", "off", null)]).find((x) => x.id === "run_of_off_days")).toBeUndefined();
  });

  it("surfaces sick or injured on the first mention, so the coach can follow up", () => {
    expect(detectPatterns([log("2026-11-03", "off", null, ["sick_injured"])]).map((p) => p.id)).toEqual(["sick_or_injured"]);
  });

  it("describes and never judges: no blaming words in any pattern", () => {
    const everything = [
      log("2026-10-31", "off", null, ["stress", "poor_sleep", "social_event", "sick_injured"]),
      log("2026-11-01", null, "off", ["stress", "poor_sleep", "social_event"]),
      log("2026-11-02", "off", null, ["stress"]),
      log("2026-11-03", "off", "off", ["stress"]),
    ];
    const text = detectPatterns(everything).map((p) => p.summary).join(" ");
    expect(detectPatterns(everything).length).toBeGreaterThanOrEqual(5);
    expect(text).not.toMatch(/fail|lazy|bad|poor (?:effort|discipline)|excuse|slack|cheat|should|blame|guilt/i);
  });
});

describe("where what they said and what the app recorded differ", () => {
  const base = { scheduledWeekdays: [0, 1, 3], today: "2026-11-06", sessionDates: [] as string[], foodLoggedDates: [] as string[] };

  it("says nothing when they agree", () => {
    expect(selfVsData({ ...base, logs: [log("2026-11-02", "on_plan", null)], sessionDates: ["2026-11-02"] })).toEqual([]);
  });

  it("flags 'on plan' training on scheduled days with no session, gently, and only from two days", () => {
    const one = selfVsData({ ...base, logs: [log("2026-11-02", "on_plan", null)] });
    expect(one).toEqual([]);
    const two = selfVsData({ ...base, logs: [log("2026-11-02", "on_plan", null), log("2026-11-03", "on_plan", null), log("2026-11-04", "on_plan", null)] }); // Wed is not scheduled
    expect(two).toHaveLength(1);
    expect(two[0].id).toBe("on_plan_no_session");
    expect(two[0].note).toContain("Mon 02/11, Tue 03/11");
    expect(two[0].note).toContain("may be a logging gap");
    expect(two[0].note).not.toContain("Wed");
  });

  it("does not count rest days as a mismatch, or any day when there is no schedule", () => {
    expect(selfVsData({ ...base, scheduledWeekdays: [], logs: [log("2026-11-02", "on_plan", null), log("2026-11-03", "on_plan", null)] })).toEqual([]);
  });

  it("flags 'on plan' food with no food logged only for someone who normally logs", () => {
    const logs = [log("2026-11-02", null, "on_plan"), log("2026-11-03", null, "on_plan")];
    expect(selfVsData({ ...base, logs, foodLoggedDates: [] })).toEqual([]); // never logs: every day would mismatch
    const m = selfVsData({ ...base, logs: [...logs, log("2026-11-04", null, "on_plan")], foodLoggedDates: ["2026-11-04", "2026-11-05", "2026-11-06"] });
    expect(m.map((x) => x.id)).toEqual(["on_plan_no_food"]);
    expect(m[0].days).toEqual(["2026-11-02", "2026-11-03"]);
  });

  it("notices when they are harder on themselves than the data is", () => {
    const m = selfVsData({ ...base, logs: [log("2026-11-02", "off", null), log("2026-11-03", "off", null)], sessionDates: ["2026-11-02", "2026-11-03"] });
    expect(m.map((x) => x.id)).toEqual(["off_but_trained"]);
    expect(m[0].note).toContain("harder on themselves");
  });

  it("ignores logs from the future", () => {
    expect(selfVsData({ ...base, today: "2026-11-02", logs: [log("2026-11-02", "on_plan", null), log("2026-11-03", "on_plan", null), log("2026-11-04", "on_plan", null)] })).toEqual([]);
  });

  it("never uses accusing words", () => {
    const m = selfVsData({ ...base, logs: [log("2026-11-02", "on_plan", "on_plan"), log("2026-11-03", "on_plan", "on_plan"), log("2026-11-05", "off", null), log("2026-11-06", "off", null)], sessionDates: ["2026-11-05", "2026-11-06"], foodLoggedDates: ["2026-11-04", "2026-11-05", "2026-11-06"] });
    expect(m.length).toBe(3);
    expect(m.map((x) => x.note).join(" ")).not.toMatch(/lie|lied|lying|dishonest|fake|cheat|caught|claim/i);
  });
});

describe("the reasons named most often", () => {
  it("counts, orders and caps them", () => {
    const logs = [log("2026-11-02", "off", null, ["stress", "busy"]), log("2026-11-03", "off", null, ["stress"]), log("2026-11-04", "off", null, ["poor_sleep", "stress", "travel"])];
    expect(topReasons(logs, 2)).toEqual([
      { reason: "stress", label: "Stress", count: 3 },
      { reason: "busy", label: "Busy", count: 1 },
    ]);
  });
});
