import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildNutritionData, type ClientNutritionRows, type NutritionData } from "../../scripts/seed/nutrition";
import { weeklySummary, type DayInput } from "../../src/lib/nutrition/adherence";
import { rowToEntry } from "../../src/lib/nutrition/entries";
import { energyCheck } from "../../src/lib/nutrition/energy-check";
import { targetsFor, type TargetRow } from "../../src/lib/nutrition/day-type";
import { dailyTotals } from "../../src/lib/nutrition/totals";
import { habitWeeks } from "../../src/lib/habits/streak";
import { streakFrom } from "../../src/lib/stats/consistency";
import { isStalled, weightTrend } from "../../src/lib/progress/moving-average";
import { addDays, weekdayMon0 } from "../../src/lib/format/au";
import { weekdaysFor } from "../../scripts/seed/training";
import { as, createTestDb } from "../rls/harness";
import { COACH_ID, clientId, insertRows, loadIdentity, profileId } from "./helpers";

const TODAY = "2026-11-04";
let db: PGlite;
let data: NutritionData;
let input: Parameters<typeof buildNutritionData>[0];

beforeAll(async () => {
  db = await createTestDb();
  const clients = await loadIdentity(db);
  input = { coachId: COACH_ID, today: TODAY, clients };
  data = buildNutritionData(input);

  await insertRows(db, "foods", data.foods);
  await insertRows(db, "recipes", data.recipes);
  await insertRows(db, "meal_plans", data.plans);
  await insertRows(db, "meal_plan_days", data.planDays);
  for (const c of data.clients) {
    await insertRows(db, "nutrition_targets", c.targets);
    await insertRows(db, "food_log_entries", c.entries);
    await insertRows(db, "daily_logs", c.dailyLogs);
    await insertRows(db, "favourite_foods", c.favourites);
    await insertRows(db, "saved_meals", c.savedMeals);
    await insertRows(db, "body_metrics", c.metrics);
    await insertRows(db, "habits", c.habits);
    await insertRows(db, "habit_logs", c.habitLogs);
  }
}, 180_000);

afterAll(async () => {
  await db.close();
});

const rows = (slug: string) => data.clients.find((c) => c.slug === slug) as ClientNutritionRows;

/** Weekly adherence for the 7 days ending `end`, computed with the app's own library code. */
function week(slug: string, end: string) {
  const c = rows(slug);
  const targetRows: TargetRow[] = c.targets.map((t) => ({ dayType: t.day_type, effectiveFrom: t.effective_from, kcal: Number(t.kcal), proteinG: Number(t.protein_g), carbsG: Number(t.carbs_g), fatG: Number(t.fat_g), fibreG: null, waterMl: null }));
  const weekdays = weekdaysFor(slug);
  const days: DayInput[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(end, -6 + i);
    const entries = c.entries.filter((e) => e.log_date === date).map((e) => rowToEntry({ ...(e as Record<string, unknown>), id: "x", created_at: "", updated_at: "", fibre_g: null, sugar_g: null, sodium_mg: null, flagged: false, flag_reason: null, coach_edited: false, edited_by: null, original_values: null, food_id: null, brand: null, provider: null, provider_food_id: null, is_quick_add: false } as never));
    const t = targetsFor(targetRows, weekdays.includes(weekdayMon0(date)) ? "training" : "rest", date);
    return { date, entryCount: entries.length, total: dailyTotals(entries.map((e) => ({ meal: e.meal, ...e.nutrients }))).total, targets: t };
  });
  return weeklySummary(days);
}

describe("nutrition seed data", () => {
  it("loads into the real schema with every constraint and foreign key satisfied", async () => {
    const n = (await db.query<{ n: number }>(`select count(*)::int as n from public.food_log_entries`)).rows[0].n;
    expect(n).toBe(data.clients.reduce((a, c) => a + c.entries.length, 0));
    expect(n).toBeGreaterThan(1500);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(buildNutritionData(input))).toBe(JSON.stringify(data));
  });

  it("consistent clients log most days and land close to their targets, week after week", () => {
    for (const slug of ["mia", "liam"]) {
      for (const end of [addDays(TODAY, -1), addDays(TODAY, -15), addDays(TODAY, -29)]) {
        const w = week(slug, end);
        expect(w.daysLogged, `${slug} logged days ending ${end}`).toBeGreaterThanOrEqual(5);
        expect(w.adherencePct ?? 0, `${slug} adherence ending ${end}`).toBeGreaterThanOrEqual(85);
      }
    }
  });

  it("Olivia is slipping: logs less, eats well over target, adherence falls", () => {
    const early = week("olivia", addDays(TODAY, -29));
    const recent = week("olivia", addDays(TODAY, -1));
    expect(recent.daysLogged).toBeLessThan(early.daysLogged);
    expect(recent.adherencePct ?? 100).toBeLessThan((early.adherencePct ?? 0) - 10);
    expect((recent.average?.kcal ?? 0) / (recent.averageTargets?.kcal ?? 1)).toBeGreaterThan(1.1);
  });

  it("Noah stopped logging food two weeks ago, after logging reliably before that", () => {
    const noah = rows("noah");
    expect(noah.entries.filter((e) => e.log_date > addDays(TODAY, -14))).toHaveLength(0);
    expect(week("noah", addDays(TODAY, -15)).daysLogged).toBeGreaterThanOrEqual(4);
  });

  it("the new client only has ten days of history", () => {
    const chloe = rows("chloe");
    const dates = chloe.entries.map((e) => e.log_date as string).sort();
    expect(dates[0] >= addDays(TODAY, -9)).toBe(true);
  });

  it("weight trends match the stories: Mia and Chloe losing, Liam gaining, Ben stalled", () => {
    const trendOf = (slug: string) => weightTrend(rows(slug).metrics.filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_on as string, weightKg: Number(m.weight_kg) })));
    const stalled = (slug: string) => isStalled(rows(slug).metrics.filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_on as string, weightKg: Number(m.weight_kg) })), TODAY);
    expect(trendOf("mia").change14 ?? 0).toBeLessThan(0);
    expect(trendOf("liam").change14 ?? 0).toBeGreaterThan(0);
    expect(stalled("ben")).toBe(true);
    expect(stalled("mia")).toBe(false);
    expect(stalled("liam")).toBe(false);
  });

  it("food entries are plausible: macros explain calories, and only the intentional ones look off", () => {
    let mismatches = 0;
    let checked = 0;
    for (const c of data.clients) {
      for (const e of c.entries) {
        if (e.is_quick_add) continue;
        const r = energyCheck({ kcal: Number(e.kcal), proteinG: Number(e.protein_g), carbsG: Number(e.carbs_g), fatG: Number(e.fat_g) }, { tolerance: 0.15, minKcal: 50 });
        if (r.status !== "skipped") checked++;
        if (r.status === "mismatch") mismatches++;
        expect(Number(e.kcal)).toBeLessThanOrEqual(2000); // no unintended outliers
      }
    }
    expect(mismatches / checked).toBeLessThan(0.05);
  });

  it("includes the review demo: a corrected typo, a flagged entry and a mismatching quick add", () => {
    const corrected = rows("mia").entries.find((e) => (e as { coach_edited?: boolean }).coach_edited);
    expect(corrected).toMatchObject({ coach_edited: true, flagged: true });
    expect((corrected as { original_values?: { quantity?: number } }).original_values?.quantity).toBe(1000);
    expect(rows("olivia").entries.some((e) => (e as { flagged?: boolean }).flagged)).toBe(true);
    const brunch = rows("ben").entries.find((e) => e.name === "Café brunch");
    expect(energyCheck({ kcal: Number(brunch?.kcal), proteinG: 18, carbsG: 60, fatG: 20, isQuickAdd: true }).status).toBe("mismatch");
  });

  it("habits show a believable run of good weeks, and the slipping client has a lower one", () => {
    const steps = (slug: string) => rows(slug).habitLogs.filter((l) => l.habit_id === rows(slug).habits[0].id).map((l) => ({ date: l.log_date as string, value: Number(l.value) }));
    const def = { kind: "steps" as const, target: 10000 };
    const weeksFor = (slug: string) => streakFrom(habitWeeks(steps(slug), def, TODAY)).weeks;
    expect(weeksFor("mia")).toBeGreaterThanOrEqual(2);
    expect(weeksFor("olivia")).toBeLessThanOrEqual(weeksFor("mia"));
  });

  it("seeds a verified food, an unverified client food, a recipe and a plan assigned to two clients", () => {
    expect(data.foods.some((f) => f.verified && f.source === "coach")).toBe(true);
    expect(data.foods.some((f) => !f.verified && f.source === "client")).toBe(true);
    expect(data.recipes).toHaveLength(1);
    expect(data.plans.filter((p) => !p.is_template).map((p) => p.client_id)).toEqual([clientId("mia"), clientId("ben")]);
  });
});

describe("seeded data behaves correctly under RLS", () => {
  it("a client sees their own diary, targets, weights and habits, and nobody else's", async () => {
    const mia = rows("mia");
    await as(db, { kind: "authenticated", userId: profileId("mia") }, async (s) => {
      expect(await s.count("public.food_log_entries")).toBe(mia.entries.length);
      expect(await s.count("public.nutrition_targets")).toBe(2);
      expect(await s.count("public.body_metrics")).toBe(mia.metrics.length);
      expect(await s.count("public.habit_logs")).toBe(mia.habitLogs.length);
      expect(await s.count("public.meal_plans")).toBe(1); // her own copy, never the template
    });
  });

  it("the coach sees everything, templates included", async () => {
    await as(db, { kind: "authenticated", userId: COACH_ID }, async (s) => {
      expect(await s.count("public.food_log_entries")).toBe(data.clients.reduce((a, c) => a + c.entries.length, 0));
      expect(await s.count("public.recipes")).toBe(1);
      expect(await s.count("public.meal_plans", "is_template")).toBe(1);
    });
  });

  it("a client's unverified food is private to them and the coach; verified and coach foods are shared", async () => {
    const soup = `name = 'Mum''s lentil soup'`;
    await as(db, { kind: "authenticated", userId: profileId("priya") }, async (s) => expect(await s.count("public.foods", soup)).toBe(1));
    await as(db, { kind: "authenticated", userId: profileId("mia") }, async (s) => {
      expect(await s.count("public.foods", soup)).toBe(0);
      expect(await s.count("public.foods", `name = 'Hayes high-protein pancakes'`)).toBe(1);
    });
  });
});
