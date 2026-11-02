import { describe, expect, it } from "vitest";
import { dayAdherence, closeness, floorScore, isLoggedDay, weeklySummary, type DayInput } from "./adherence";
import { showFoodDbBanner, FOOD_DB_BANNER_TEXT } from "./banner";
import { resolveDayType, targetsFor, type TargetRow } from "./day-type";
import { energyCheck } from "./energy-check";
import { macroSplit } from "./macro-split";
import { detectOutlier } from "./outliers";
import { scaleNutrients } from "./scale";
import { dailyTotals, remaining, sumNutrients } from "./totals";
import type { Nutrients, Targets } from "./types";

const n = (kcal: number, proteinG: number, carbsG: number, fatG: number, extra: Partial<Nutrients> = {}): Nutrients => ({
  kcal, proteinG, carbsG, fatG, fibreG: null, sugarG: null, sodiumMg: null, ...extra,
});

describe("scaleNutrients", () => {
  const chicken = { servingSize: 100, nutrients: n(165, 31, 0, 3.6) };

  it("scales linearly from the serving size", () => {
    expect(scaleNutrients(chicken, 150)).toEqual(n(247.5, 46.5, 0, 5.4));
    expect(scaleNutrients(chicken, 100)).toEqual(chicken.nutrients);
    expect(scaleNutrients(chicken, 0).kcal).toBe(0);
  });

  it("works per piece", () => {
    const egg = { servingSize: 1, nutrients: n(78, 6.5, 0.4, 5.3) };
    expect(scaleNutrients(egg, 3)).toEqual(n(234, 19.5, 1.2, 15.9));
    expect(scaleNutrients(egg, 0.5).kcal).toBe(39);
  });

  it("scales optional nutrients and keeps unknowns null", () => {
    const oats = { servingSize: 100, nutrients: n(379, 13.2, 67.7, 6.5, { fibreG: 10 }) };
    const r = scaleNutrients(oats, 40);
    expect(r.fibreG).toBe(4);
    expect(r.sugarG).toBeNull();
    expect(r.sodiumMg).toBeNull();
  });

  it("rejects nonsense", () => {
    expect(() => scaleNutrients(chicken, -1)).toThrow(RangeError);
    expect(() => scaleNutrients(chicken, NaN)).toThrow(RangeError);
    expect(() => scaleNutrients({ servingSize: 0, nutrients: n(1, 1, 1, 1) }, 5)).toThrow(RangeError);
  });
});

describe("totals", () => {
  const entries = [
    { meal: "breakfast" as const, ...n(300, 20, 30, 10, { fibreG: 5 }) },
    { meal: "breakfast" as const, ...n(100, 5, 10, 4) },
    { meal: "dinner" as const, ...n(600, 45, 50, 20, { fibreG: 8 }) },
  ];

  it("sums per day and per meal", () => {
    const d = dailyTotals(entries);
    expect(d.total).toMatchObject({ kcal: 1000, proteinG: 70, carbsG: 90, fatG: 34, fibreG: 13 });
    expect(d.byMeal.breakfast.kcal).toBe(400);
    expect(d.byMeal.lunch.kcal).toBe(0);
    expect(d.byMeal.dinner.fibreG).toBe(8);
    expect(d.entryCount).toBe(3);
  });

  it("an empty day is all zeros", () => {
    expect(sumNutrients([]).kcal).toBe(0);
    expect(dailyTotals([]).entryCount).toBe(0);
  });

  it("avoids floating point drift", () => {
    expect(sumNutrients([n(0.1, 0, 0, 0), n(0.2, 0, 0, 0)]).kcal).toBe(0.3);
  });

  it("computes what's left, negative when over", () => {
    const t: Targets = { kcal: 2500, proteinG: 180, carbsG: 280, fatG: 70 };
    expect(remaining(t, n(1000, 70, 90, 34))).toEqual({ kcal: 1500, proteinG: 110, carbsG: 190, fatG: 36 });
    expect(remaining(t, n(2700, 200, 300, 80)).kcal).toBe(-200);
  });
});

describe("energyCheck (4/4/9, 10 % tolerance)", () => {
  it("passes consistent entries", () => {
    const r = energyCheck({ kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 });
    expect(r.status).toBe("ok");
  });

  it("flags entries more than 10 % away from the macro maths", () => {
    const r = energyCheck({ kcal: 500, proteinG: 20, carbsG: 20, fatG: 10 }); // macros say 250
    expect(r).toMatchObject({ status: "mismatch", expectedKcal: 250 });
  });

  it("the boundary is strictly more than 10 %", () => {
    // expected 400, logged 444.4... = 10% exactly of logged would be 400/444.44; use a clean case: logged 400, expected 360 -> 10 %
    expect(energyCheck({ kcal: 400, proteinG: 90, carbsG: 0, fatG: 0 }).status).toBe("ok"); // exactly 10 %
    expect(energyCheck({ kcal: 400, proteinG: 85, carbsG: 0, fatG: 0 }).status).toBe("mismatch"); // 15 %
  });

  it("skips tiny entries and quick-adds without macros", () => {
    expect(energyCheck({ kcal: 2, proteinG: 0.3, carbsG: 0, fatG: 0 })).toEqual({ status: "skipped", reason: "too_small" });
    expect(energyCheck({ kcal: 450, proteinG: 0, carbsG: 0, fatG: 0, isQuickAdd: true })).toEqual({ status: "skipped", reason: "no_macros" });
  });

  it("flags a non-trivial entry with calories but no macros when it isn't a quick-add", () => {
    expect(energyCheck({ kcal: 450, proteinG: 0, carbsG: 0, fatG: 0 }).status).toBe("mismatch");
  });

  it("alcohol (7 kcal/g) legitimately trips it: the check is advisory", () => {
    expect(energyCheck({ kcal: 150, proteinG: 0, carbsG: 4, fatG: 0 }).status).toBe("mismatch");
  });
});

describe("detectOutlier", () => {
  it("flags single entries above the configurable limits", () => {
    expect(detectOutlier(n(2500, 40, 100, 50))).toEqual({ isOutlier: true, exceeded: ["kcal"] });
    expect(detectOutlier(n(800, 200, 500, 20)).exceeded).toEqual(["proteinG", "carbsG"]);
    expect(detectOutlier(n(800, 40, 100, 20)).isOutlier).toBe(false);
    expect(detectOutlier(n(2000, 150, 400, 150)).isOutlier).toBe(false); // at the limit is fine
  });

  it("accepts custom limits", () => {
    expect(detectOutlier(n(600, 10, 10, 10), { kcal: 500, proteinG: 99, carbsG: 99, fatG: 99 }).isOutlier).toBe(true);
  });
});

describe("macroSplit", () => {
  it("shares energy by 4/4/9 and always sums to 100", () => {
    expect(macroSplit({ proteinG: 150, carbsG: 250, fatG: 70 })).toEqual({ proteinPct: 27, carbsPct: 45, fatPct: 28 });
    for (const m of [{ proteinG: 33, carbsG: 33, fatG: 33 }, { proteinG: 1, carbsG: 1, fatG: 1 }, { proteinG: 100, carbsG: 0, fatG: 0 }, { proteinG: 17, carbsG: 61, fatG: 9 }]) {
      const s = macroSplit(m)!;
      expect(s.proteinPct + s.carbsPct + s.fatPct).toBe(100);
    }
  });

  it("is null with nothing to split", () => {
    expect(macroSplit({ proteinG: 0, carbsG: 0, fatG: 0 })).toBeNull();
  });
});

describe("adherence", () => {
  const targets: Targets = { kcal: 2500, proteinG: 180, carbsG: 280, fatG: 70 };

  it("closeness is symmetric around the target and steep: 10 % off scores 80 %, half off scores zero", () => {
    expect(closeness(2500, 2500)).toBe(1);
    expect(closeness(2250, 2500)).toBeCloseTo(0.8, 5);
    expect(closeness(2750, 2500)).toBeCloseTo(0.8, 5);
    expect(closeness(3125, 2500)).toBeCloseTo(0.5, 5); // 25 % over
    expect(closeness(3750, 2500)).toBe(0);
    expect(closeness(0, 2500)).toBe(0);
    expect(closeness(6000, 2500)).toBe(0); // clamped
    expect(closeness(2250, 2500, 1)).toBeCloseTo(0.9, 5); // the band is configurable
  });

  it("protein is a floor", () => {
    expect(floorScore(180, 180)).toBe(1);
    expect(floorScore(220, 180)).toBe(1);
    expect(floorScore(90, 180)).toBe(0.5);
  });

  it("a perfect day scores 100 and a poor one much lower", () => {
    expect(dayAdherence(n(2500, 180, 280, 70), targets).score).toBe(100);
    const poor = dayAdherence(n(1200, 70, 120, 30), targets);
    expect(poor.score).toBeLessThan(25);
    expect(poor.perMetric.proteinG).toBe(39);
  });

  it("over-eating protein is not penalised but over-eating calories is", () => {
    const a = dayAdherence(n(2500, 250, 280, 70), targets);
    expect(a.perMetric.proteinG).toBe(100);
    const b = dayAdherence(n(3500, 180, 280, 70), targets);
    expect(b.perMetric.kcal).toBe(20); // 40 % over target
  });

  it("only counts a day as logged with an entry and enough calories", () => {
    expect(isLoggedDay({ entryCount: 0, total: n(0, 0, 0, 0) })).toBe(false);
    expect(isLoggedDay({ entryCount: 1, total: n(80, 0, 20, 0) })).toBe(false); // one banana is not a day
    expect(isLoggedDay({ entryCount: 5, total: n(2100, 150, 200, 60) })).toBe(true);
  });

  const day = (date: string, entryCount: number, total: Nutrients, t: Targets | null = targets): DayInput => ({ date, entryCount, total, targets: t });

  it("summarises a week using logged days only", () => {
    const week: DayInput[] = [
      day("2026-11-02", 4, n(2500, 180, 280, 70)),
      day("2026-11-03", 4, n(2000, 150, 220, 60)),
      day("2026-11-04", 0, n(0, 0, 0, 0)),
      day("2026-11-05", 1, n(90, 1, 20, 0)), // not a logged day
    ];
    const s = weeklySummary(week);
    expect(s.daysInPeriod).toBe(4);
    expect(s.daysLogged).toBe(2);
    expect(s.average).toEqual({ kcal: 2250, proteinG: 165, carbsG: 250, fatG: 65 });
    expect(s.averageTargets).toEqual(targets);
    expect(s.adherencePct).toBeGreaterThan(80);
    expect(s.adherencePct).toBeLessThan(100);
    expect(s.split).not.toBeNull();
  });

  it("handles a week with nothing logged, and logged days without targets", () => {
    expect(weeklySummary([day("2026-11-02", 0, n(0, 0, 0, 0))])).toMatchObject({ daysLogged: 0, average: null, adherencePct: null, split: null });
    const noTargets = weeklySummary([day("2026-11-02", 3, n(2000, 150, 200, 60), null)]);
    expect(noTargets.daysLogged).toBe(1);
    expect(noTargets.adherencePct).toBeNull();
    expect(noTargets.averageTargets).toBeNull();
  });

  it("averages different training/rest targets across the logged days", () => {
    const training: Targets = { kcal: 2800, proteinG: 180, carbsG: 340, fatG: 70 };
    const rest: Targets = { kcal: 2200, proteinG: 180, carbsG: 220, fatG: 70 };
    const s = weeklySummary([day("2026-11-02", 3, n(2800, 180, 340, 70), training), day("2026-11-03", 3, n(2200, 180, 220, 70), rest)]);
    expect(s.averageTargets?.kcal).toBe(2500);
    expect(s.adherencePct).toBe(100);
  });
});

describe("resolveDayType and targetsFor", () => {
  const base = { scheduledWeekdays: [0, 2, 4], hasSession: false, availableTypes: ["training", "rest"] as ("training" | "rest")[] };

  it("override beats the schedule and sessions", () => {
    expect(resolveDayType({ ...base, override: "rest", date: "2026-11-02", hasSession: true })).toBe("rest"); // Monday is scheduled
    expect(resolveDayType({ ...base, override: "training", date: "2026-11-03" })).toBe("training"); // Tuesday isn't
  });

  it("uses the program schedule, then whether they trained, else rest", () => {
    expect(resolveDayType({ ...base, override: null, date: "2026-11-02" })).toBe("training"); // Monday
    expect(resolveDayType({ ...base, override: null, date: "2026-11-03" })).toBe("rest"); // Tuesday
    expect(resolveDayType({ ...base, override: null, date: "2026-11-03", hasSession: true })).toBe("training");
  });

  it("with only one kind of target, it applies every day", () => {
    expect(resolveDayType({ ...base, availableTypes: ["rest"], override: "training", date: "2026-11-02" })).toBe("rest");
  });

  const rows: TargetRow[] = [
    { dayType: "training", effectiveFrom: "2026-10-01", kcal: 2600, proteinG: 180, carbsG: 300, fatG: 70, fibreG: null, waterMl: null },
    { dayType: "training", effectiveFrom: "2026-10-20", kcal: 2700, proteinG: 185, carbsG: 320, fatG: 70, fibreG: null, waterMl: null },
    { dayType: "rest", effectiveFrom: "2026-10-01", kcal: 2200, proteinG: 180, carbsG: 220, fatG: 70, fibreG: null, waterMl: 3000 },
  ];

  it("picks the newest target row that has come into force", () => {
    expect(targetsFor(rows, "training", "2026-10-10")?.kcal).toBe(2600);
    expect(targetsFor(rows, "training", "2026-10-25")?.kcal).toBe(2700);
    expect(targetsFor(rows, "rest", "2026-10-25")?.kcal).toBe(2200);
  });

  it("returns null before any target exists and falls back to the other type if one is missing", () => {
    expect(targetsFor(rows, "training", "2026-09-01")).toBeNull();
    expect(targetsFor([rows[0]], "rest", "2026-10-10")?.kcal).toBe(2600);
  });
});

describe("food database banner (D-039)", () => {
  it("shows to coaches always, and to clients only when the deployment opts in", () => {
    expect(showFoodDbBanner({ role: "coach" })).toBe(true);
    expect(showFoodDbBanner({ role: "client" })).toBe(false);
    expect(showFoodDbBanner({ role: "client", showToClients: false })).toBe(false);
    expect(showFoodDbBanner({ role: "client", showToClients: true })).toBe(true);
    expect(showFoodDbBanner({ role: null, showToClients: true })).toBe(false);
    expect(FOOD_DB_BANNER_TEXT).toBe("Food database: TBC (placeholder data only)");
  });
});

import { mealTypeFromName } from "./meal-name";

describe("mealTypeFromName", () => {
  it("maps plan meal names to diary meals", () => {
    expect(mealTypeFromName("Breakfast")).toBe("breakfast");
    expect(mealTypeFromName("Big brekkie")).toBe("breakfast");
    expect(mealTypeFromName("Lunch")).toBe("lunch");
    expect(mealTypeFromName("Dinner")).toBe("dinner");
    expect(mealTypeFromName("Snacks")).toBe("snacks");
    expect(mealTypeFromName("Pre-workout")).toBe("snacks");
    expect(mealTypeFromName("")).toBe("snacks");
  });
});

describe("portions", () => {
  it("describes a portion by name and weight, and an entry by count", async () => {
    const { portionOptionLabel, portionAmountText, portionQuantity, parsePortions, findPortion } = await import("./portions");
    expect(portionOptionLabel({ label: "scoop", amount: 30 }, "g")).toBe("scoop (30 g)");
    expect(portionOptionLabel({ label: "cup", amount: 250 }, "mL")).toBe("cup (250 mL)");
    expect(portionAmountText({ quantity: 30, unit: "g", portion_label: "scoop", portion_count: 1 })).toBe("1 scoop (30 g)");
    expect(portionAmountText({ quantity: 60, unit: "g", portion_label: "scoop", portion_count: 2 })).toBe("2 × scoop (60 g)");
    expect(portionAmountText({ quantity: 15, unit: "g", portion_label: "scoop", portion_count: 0.5 })).toBe("0.5 × scoop (15 g)");
    expect(portionAmountText({ quantity: 60, unit: "g", portion_label: null, portion_count: null })).toBeNull();
    expect(portionQuantity({ label: "scoop", amount: 30 }, 1 / 3)).toBe(10);
    expect(findPortion([{ label: "scoop", amount: 30 }], "scoop")?.amount).toBe(30);
    expect(findPortion([{ label: "scoop", amount: 30 }], "SCOOP")).toBeUndefined();
    // jsonb read back from the database: bad entries are dropped, not trusted
    expect(parsePortions([{ label: "scoop", amount: 30 }, { label: "", amount: 5 }, { label: "x", amount: -1 }, "nope", null])).toEqual([{ label: "scoop", amount: 30 }]);
    expect(parsePortions(null)).toEqual([]);
    expect(parsePortions({ label: "scoop", amount: 30 })).toEqual([]);
  });
});
