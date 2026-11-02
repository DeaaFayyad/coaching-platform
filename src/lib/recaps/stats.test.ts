import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/format/au";
import { assembleHub, type HubRaw } from "@/lib/stats/assemble";
import { journey, recapDays } from "@/lib/stats/timeline";
import { defaultCaption, dueRecapDay, recapPeriod, recapStatsFrom, worthMaking } from "./stats";

const START = "2026-08-03";
const journeyCheckpointDate = (day: number) => journey(START, addDays(START, 200)).checkpoints.find((c) => c.key === `day${day}`)!.date;

describe("when is a recap due?", () => {
  it("at day 30, 60 and 90, and then every month, for two weeks after", () => {
    expect(dueRecapDay(START, addDays(START, 29))).toBeNull(); // 29 days in
    expect(dueRecapDay(START, addDays(START, 30))).toBe(30); // the day-30 checkpoint
    expect(dueRecapDay(START, addDays(START, 43))).toBe(30); // still within the two weeks' grace
    expect(dueRecapDay(START, addDays(START, 44))).toBeNull(); // too late for day 30, too early for 60
    expect(dueRecapDay(START, addDays(START, 60))).toBe(60);
    expect(dueRecapDay(START, addDays(START, 90))).toBe(90);
    expect(dueRecapDay(START, addDays(START, 120))).toBe(120);
    expect(dueRecapDay(START, addDays(START, 360))).toBe(360);
  });

  it("is never due before day 30, or on the start date", () => {
    expect(dueRecapDay(START, START)).toBeNull();
    expect(dueRecapDay(START, addDays(START, -3))).toBeNull();
  });

  it("agrees with the hub's checkpoints and its list of recap days", () => {
    for (const day of [30, 60, 90]) {
      expect(dueRecapDay(START, journeyCheckpointDate(day))).toBe(day);
      expect(recapDays(START, journeyCheckpointDate(day))).toContain(day);
    }
  });

  it("covers the month ending on that day", () => {
    expect(recapPeriod(START, 30)).toEqual({ periodStart: START, periodEnd: addDays(START, 29) });
    expect(recapPeriod(START, 90)).toEqual({ periodStart: addDays(START, 60), periodEnd: addDays(START, 89) });
  });
});

const sessionsFor = (from: string, perWeek: number[], kg = 3000) => perWeek.flatMap((n, w) => [0, 1, 3, 4].slice(0, n).map((d) => ({ date: addDays(from, w * 7 + d), kg, sets: 18 })));

function rawFor(today: string, perWeek: number[], extra: Partial<HubRaw> = {}): HubRaw {
  const sessions = sessionsFor(START, perWeek);
  return {
    today,
    startDate: START,
    program: { plannedPerWeek: 4, startDate: START },
    training: { sessions, lifts: sessions.filter((_, i) => i % 2 === 0).map((s, i) => ({ exercise_id: "sq", date: s.date, e1rm: 50 + i * 1.5, top: 42 })) },
    exerciseNames: new Map([["sq", "Back Squat"]]),
    records: [{ exerciseId: "sq", type: "max_weight", value: 70, achievedOn: addDays(START, 20), isBaseline: false }],
    weights: Array.from({ length: 28 }, (_, i) => ({ date: addDays(START, i), weightKg: 80 - i * 0.05 })),
    bodySeries: [],
    photos: [],
    checkInDates: [addDays(START, 6), addDays(START, 13)],
    firstMealOn: addDays(START, 1),
    foodWeeks: [],
    bestHabit: null,
    existingMilestoneKeys: new Set(),
    headline: ["strength", "consistency", "body"],
    range: "custom",
    customFrom: START,
    ...extra,
  };
}

describe("a recap's numbers", () => {
  const today = addDays(START, 29);
  const raw = rawFor(today, [4, 4, 4, 4, 2]);
  const stats = recapStatsFrom({ raw, computed: assembleHub(raw), dayNumber: 30, milestones: [{ title: "Your 10th workout", achievedOn: addDays(START, 20) }, { title: "Before the period", achievedOn: addDays(START, -5) }] });

  it("counts the sessions and kilograms in the period, and the never-reset totals", () => {
    expect(stats.sessions).toBe(raw.training.sessions.length);
    expect(stats.kgLifted).toBe(raw.training.sessions.length * 3000);
    expect(stats.totalSessions).toBe(raw.training.sessions.length);
    expect(stats.weeksWithCoach).toBeGreaterThanOrEqual(4);
    expect(stats.periodStart).toBe(START);
    expect(stats.periodEnd).toBe(addDays(START, 29));
  });

  it("shows strength going up, a PR from the period and milestones only from the period", () => {
    expect(stats.lift?.name).toMatch(/Back Squat/);
    expect(stats.lift!.deltaKg).toBeGreaterThan(0);
    expect(stats.prs).toEqual([{ name: "Back Squat", on: addDays(START, 20) }]);
    expect(stats.milestones).toEqual(["Your 10th workout"]);
  });

  it("counts good weeks in the period and keeps the weight trend for the coach", () => {
    expect(stats.goodWeeks).toBeGreaterThanOrEqual(3);
    expect(stats.weight?.deltaKg).toBeLessThan(0);
  });

  it("leaves out a lift that did not improve (a recap only celebrates)", () => {
    const flat = rawFor(today, [4, 4, 4, 4, 2]);
    flat.training.lifts = flat.training.lifts.map((l) => ({ ...l, e1rm: 60 }));
    expect(recapStatsFrom({ raw: flat, computed: assembleHub(flat), dayNumber: 30, milestones: [] }).lift).toBeNull();
  });

  it("is only worth making when there was training in the month", () => {
    expect(worthMaking(stats)).toBe(true);
    const quiet = rawFor(today, [0, 0, 0, 0, 0]);
    expect(worthMaking(recapStatsFrom({ raw: quiet, computed: assembleHub(quiet), dayNumber: 30, milestones: [] }))).toBe(false);
  });
});

describe("the starting caption", () => {
  const raw = rawFor(addDays(START, 29), [4, 4, 4, 4, 2]);
  const stats = recapStatsFrom({ raw, computed: assembleHub(raw), dayNumber: 30, milestones: [] });

  it("is warm and specific, uses only numbers from the stats, and fits the limit", () => {
    const text = defaultCaption(stats, "Jordan");
    expect(text).toContain("30 days in with Jordan");
    expect(text).toContain(`${stats.sessions} workouts`);
    expect(text.length).toBeLessThanOrEqual(400);
    const numbers = (text.match(/\d[\d,.]*/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
    const allowed = new Set([stats.dayNumber, stats.sessions, stats.kgLifted, stats.lift?.deltaKg ?? -1]);
    for (const n of numbers) expect(allowed.has(n), String(n)).toBe(true);
  });

  it("never mentions weight, a streak, or anything missed", () => {
    expect(defaultCaption({ ...stats, weight: { thenKg: 80, nowKg: 78, deltaKg: -2 } }, "Jordan")).not.toMatch(/weight|kg lost|streak|miss|lost|fail|behind/i);
  });
});
