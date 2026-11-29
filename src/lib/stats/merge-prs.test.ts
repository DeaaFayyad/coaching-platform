import { describe, expect, it } from "vitest";
import { assembleHub, type HubRaw } from "./assemble";
import { countedTitle, countTitles, mergePrMilestones, prExerciseOf } from "./merge-prs";

const BENCH = "11111111-1111-4111-8111-111111111111";
const pr = (day: string, exercise = BENCH, client = "mia") => ({ key: `pr:${exercise}:${day}`, title: "New PR: Barbell Bench Press", achievedOn: day, client });

describe("merging PR milestones", () => {
  it("reads the exercise from a PR key and nothing from any other key", () => {
    expect(prExerciseOf(`pr:${BENCH}:2026-11-03`)).toBe(BENCH);
    expect(prExerciseOf("sessions:25")).toBeNull();
    expect(prExerciseOf("early:first_pr")).toBeNull();
  });

  it("shows two records on one lift once, as the latest, with the count and every key", () => {
    const other = { key: "sessions:25", title: "Your 25th workout", achievedOn: "2026-11-02", client: "mia" };
    const merged = mergePrMilestones([pr("2026-11-03"), other, pr("2026-10-30")]);
    expect(merged.map((m) => [m.achievedOn, m.count])).toEqual([["2026-11-03", 2], ["2026-11-02", 1]]);
    expect(merged[0].keys).toEqual([`pr:${BENCH}:2026-11-03`, `pr:${BENCH}:2026-10-30`]);
    expect(countedTitle(merged[0].title, merged[0].count)).toBe("New PR: Barbell Bench Press (2 times)");
    expect(countedTitle(merged[1].title, merged[1].count)).toBe("Your 25th workout");
  });

  it("keeps the latest even when the list is oldest first, and never merges two people or two lifts", () => {
    expect(mergePrMilestones([pr("2026-10-30"), pr("2026-11-03")])[0].achievedOn).toBe("2026-11-03");
    const two = mergePrMilestones([pr("2026-11-03"), pr("2026-11-02", BENCH, "liam"), pr("2026-11-01", "22222222-2222-4222-8222-222222222222")], (m) => m.client);
    expect(two).toHaveLength(3);
  });

  it("counts repeated bare titles", () => {
    expect(countTitles(["A", "B", "A"])).toEqual(["A (2 times)", "B"]);
  });
});

describe("wins this week", () => {
  const raw = (): HubRaw => ({
    today: "2026-11-04",
    startDate: "2026-08-03",
    program: null,
    training: { sessions: [], lifts: [] },
    exerciseNames: new Map([[BENCH, "Barbell Bench Press"]]),
    records: [
      { exerciseId: BENCH, type: "max_weight", value: 80, achievedOn: "2026-10-31", isBaseline: false },
      { exerciseId: BENCH, type: "max_weight", value: 82.5, achievedOn: "2026-11-03", isBaseline: false },
    ],
    weights: [],
    bodySeries: [],
    photos: [],
    checkInDates: [],
    firstMealOn: null,
    foodWeeks: [],
    bestHabit: null,
    existingMilestoneKeys: new Set(),
    headline: ["strength"],
    range: "since_start",
  });

  it("one lift going up on two days is one win, and every win has its own id", () => {
    const { wins } = assembleHub(raw());
    const bench = wins.filter((w) => w.title === "New PR: Barbell Bench Press");
    expect(bench).toHaveLength(1);
    expect(bench[0].detail).toMatch(/^2 new bests this week\. Latest: .*82\.5/);
    expect(new Set(wins.map((w) => w.id)).size).toBe(wins.length);
  });

  it("two lifts that happen to share a name stay two wins with two ids", () => {
    const r = raw();
    r.exerciseNames = new Map([[BENCH, "Barbell Bench Press"], ["other", "Barbell Bench Press"]]);
    r.records = [r.records[1], { ...r.records[0], exerciseId: "other" }];
    const { wins } = assembleHub(r);
    expect(wins.filter((w) => w.kind === "pr").map((w) => w.id)).toEqual([`pr:${BENCH}`, "pr:other"]);
  });
});
