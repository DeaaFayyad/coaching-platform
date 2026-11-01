import { describe, expect, it } from "vitest";
import { assembleTree, cloneWeek, emptyWeek, moveItem, newExercise, planWeeks } from "./tree";

describe("moveItem", () => {
  it("moves up and down and clamps at the ends", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate its input", () => {
    const input = ["a", "b"];
    moveItem(input, 0, 1);
    expect(input).toEqual(["a", "b"]);
  });
});

describe("cloneWeek", () => {
  it("copies content but gives every node a new id", () => {
    const week = emptyWeek(2);
    week.days[0].exercises.push(newExercise("ex-1"));
    const copy = cloneWeek(week);
    expect(copy.id).not.toBe(week.id);
    expect(copy.days.map((d) => d.name)).toEqual(week.days.map((d) => d.name));
    expect(copy.days[0].id).not.toBe(week.days[0].id);
    expect(copy.days[0].exercises[0].id).not.toBe(week.days[0].exercises[0].id);
    expect(copy.days[0].exercises[0].exercise_id).toBe("ex-1");
  });
});

describe("newExercise", () => {
  it("defaults to a sensible prescription and inherits from the previous exercise", () => {
    expect(newExercise("x")).toMatchObject({ sets: 3, reps: "8-10", rest_seconds: 90, target_load_kg: null });
    const prev = { ...newExercise("p"), sets: 5, reps: "5", rest_seconds: 180, target_rpe: 8 };
    expect(newExercise("x", prev)).toMatchObject({ sets: 5, reps: "5", rest_seconds: 180, target_rpe: 8, target_load_kg: null });
  });
});

describe("assembleTree", () => {
  it("builds a sorted tree from flat rows", () => {
    const tree = assembleTree(
      { id: "p", name: "P", description: "", schedule_weekdays: [4, 0] },
      [{ id: "w2", position: 1, name: null }, { id: "w1", position: 0, name: "Base" }],
      [
        { id: "d2", week_id: "w1", position: 1, name: "Lower", notes: "" },
        { id: "d1", week_id: "w1", position: 0, name: "Upper", notes: "" },
        { id: "d3", week_id: "w2", position: 0, name: "Upper", notes: "" },
      ],
      [
        { id: "e2", day_id: "d1", position: 1, exercise_id: "x2", sets: 3, reps: "8", target_load_kg: null, target_rpe: null, rest_seconds: null, notes: "", superset_group: null },
        { id: "e1", day_id: "d1", position: 0, exercise_id: "x1", sets: 4, reps: "5", target_load_kg: "100" as unknown as number, target_rpe: 8, rest_seconds: 120, notes: "", superset_group: null },
      ],
    );
    expect(tree.schedule_weekdays).toEqual([0, 4]);
    expect(tree.weeks.map((w) => w.id)).toEqual(["w1", "w2"]);
    expect(tree.weeks[0].days.map((d) => d.name)).toEqual(["Upper", "Lower"]);
    expect(tree.weeks[0].days[0].exercises.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(tree.weeks[0].days[0].exercises[0].target_load_kg).toBe(100); // numeric strings become numbers
    expect(planWeeks(tree)[0].days[1]).toEqual({ id: "d2", name: "Lower", position: 1 });
  });
});
