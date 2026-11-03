import { describe, expect, it } from "vitest";
import { HEAT_GROUPS, dayStats, heatLevel, moveDay, muscleCoverage, visibleWeeks, weekLayout } from "./program-calendar";
import type { ProgramTree, TreeDay, TreeExercise, TreeWeek } from "./tree";

const ex = (id: string, sets: number): TreeExercise => ({ id: `e-${id}-${sets}`, exercise_id: id, sets, reps: "8", target_load_kg: null, target_rpe: null, rest_seconds: 90, notes: "", superset_group: null });
const day = (name: string, ...exs: TreeExercise[]): TreeDay => ({ id: name, name, notes: "", exercises: exs });
const week = (id: string, ...days: TreeDay[]): TreeWeek => ({ id, name: null, days });
const tree = (weekdays: number[], ...weeks: TreeWeek[]): ProgramTree => ({ id: "p", name: "P", description: "", schedule_weekdays: weekdays, weeks });
const GROUP: Record<string, string> = { bench: "chest", row: "back", squat: "quads", curl: "biceps" };
const groupOf = (id: string) => GROUP[id];

describe("which weekday each day falls on", () => {
  it("puts day N on the Nth ticked weekday when the counts match", () => {
    const w = week("w", day("A"), day("B"), day("C"));
    const l = weekLayout(w, [4, 0, 2]);
    expect(l.scheduled).toBe(true);
    expect(l.slots.map((d) => d?.name ?? null)).toEqual(["A", null, "B", null, "C", null, null]);
    expect(l.flexible).toEqual([]);
  });

  it("leaves a week flexible when the counts differ or no weekdays are ticked", () => {
    const w = week("w", day("A"), day("B"));
    expect(weekLayout(w, [0, 2, 4]).scheduled).toBe(false);
    expect(weekLayout(w, [0, 2, 4]).flexible.map((d) => d.name)).toEqual(["A", "B"]);
    expect(weekLayout(w, []).scheduled).toBe(false);
    expect(weekLayout(week("w"), [0]).scheduled).toBe(false);
  });

  it("ignores repeated or impossible weekdays", () => {
    expect(weekLayout(week("w", day("A"), day("B")), [1, 1, 3, 9, -1]).slots.map((d) => d?.name ?? null)).toEqual([null, "A", null, "B", null, null, null]);
  });
});

describe("what a day and a week train", () => {
  it("sums the sets and names the biggest groups", () => {
    const d = day("A", ex("bench", 4), ex("row", 3), ex("curl", 2), ex("squat", 1), ex("unknown", 5));
    expect(dayStats(d, groupOf)).toEqual({ exercises: 5, sets: 15, groups: ["chest", "back", "biceps"] });
  });

  it("counts sets per muscle group across the week, with every group listed", () => {
    const c = muscleCoverage(week("w", day("A", ex("bench", 4), ex("row", 3)), day("B", ex("bench", 3), ex("squat", 5))), groupOf);
    expect(Object.keys(c)).toEqual([...HEAT_GROUPS]);
    expect(c).toMatchObject({ chest: 7, back: 3, quads: 5, biceps: 0 });
  });

  it("shades from none to heavy", () => {
    expect([0, 1, 4, 5, 9, 10, 14, 15, 30].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("the window of weeks", () => {
  it("shows 1, 2 or 4 weeks and keeps the window inside the program", () => {
    expect(visibleWeeks(10, 3, 4)).toEqual([3, 4, 5, 6]);
    expect(visibleWeeks(10, 9, 4)).toEqual([6, 7, 8, 9]);
    expect(visibleWeeks(3, 0, 4)).toEqual([0, 1, 2]);
    expect(visibleWeeks(6, -2, 2)).toEqual([0, 1]);
    expect(visibleWeeks(0, 0, 2)).toEqual([]);
  });
});

describe("moving a day", () => {
  const t = tree([0, 2, 4], week("w1", day("A"), day("B"), day("C")), week("w2", day("D"), day("E"), day("F")));
  const names = (w: TreeWeek) => w.days.map((d) => d.name);

  it("reorders within a week (so each day takes a different weekday)", () => {
    const next = moveDay(t, { week: 0, day: 0 }, { week: 0, index: 2 });
    expect(names(next.weeks[0])).toEqual(["B", "C", "A"]);
    expect(names(next.weeks[1])).toEqual(["D", "E", "F"]);
    expect(names(moveDay(t, { week: 0, day: 2 }, { week: 0, index: 0 }).weeks[0])).toEqual(["C", "A", "B"]);
  });

  it("moves a day into another week, which then no longer matches the weekdays", () => {
    const next = moveDay(t, { week: 0, day: 1 }, { week: 1, index: 1 });
    expect(names(next.weeks[0])).toEqual(["A", "C"]);
    expect(names(next.weeks[1])).toEqual(["D", "B", "E", "F"]);
    expect(weekLayout(next.weeks[1], next.schedule_weekdays).scheduled).toBe(false);
  });

  it("changes nothing for a drop where it already is, an unknown place, or a full week; and never edits the original", () => {
    expect(moveDay(t, { week: 0, day: 1 }, { week: 0, index: 1 })).toBe(t);
    expect(moveDay(t, { week: 5, day: 0 }, { week: 0, index: 0 })).toBe(t);
    expect(moveDay(t, { week: 0, day: 9 }, { week: 1, index: 0 })).toBe(t);
    expect(moveDay(t, { week: 0, day: 0 }, { week: 1, index: 0 }, 3)).toBe(t);
    moveDay(t, { week: 0, day: 0 }, { week: 1, index: 0 });
    expect(names(t.weeks[0])).toEqual(["A", "B", "C"]);
  });

  it("clamps an index past the end", () => {
    expect(names(moveDay(t, { week: 0, day: 0 }, { week: 1, index: 99 }).weeks[1])).toEqual(["D", "E", "F", "A"]);
    expect(names(moveDay(t, { week: 0, day: 0 }, { week: 0, index: 99 }).weeks[0])).toEqual(["B", "C", "A"]);
  });
});
