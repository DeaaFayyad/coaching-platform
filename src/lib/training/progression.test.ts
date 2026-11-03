import { describe, expect, it } from "vitest";
import { suggestProgression, suggestProgressions, targetRowIds, topOfRange, type ProgressionExercise, type RecentSets } from "./progression";
import type { ProgramTree } from "./tree";

const ex = (over: Partial<ProgressionExercise> = {}): ProgressionExercise => ({ exerciseId: "bench", name: "Bench Press", equipment: "barbell", exerciseType: "weight_reps", reps: "8-10", targetRpe: null, targetLoadKg: 60, ...over });
const set = (weightKg: number, reps: number, rpe: number | null = null, isWarmup = false) => ({ weightKg, reps, rpe, isWarmup });
const session = (on: string, ...sets: ReturnType<typeof set>[]): RecentSets => ({ performedOn: on, sets });
const good = (on: string) => session(on, set(40, 10, null, true), set(60, 10), set(60, 10), set(60, 10, 8));

describe("reading the plan's rep range", () => {
  it("takes the top of a range or the single number, and nothing else", () => {
    expect(["8-10", "8 – 10", "8 to 10", "8", " 12 "].map(topOfRange)).toEqual([10, 10, 10, 8, 12]);
    for (const bad of ["AMRAP", "to failure", "5x5", "", "8-10 each", "0", "99"]) expect(topOfRange(bad)).toBeNull();
  });
});

describe("ready to add weight?", () => {
  it("suggests the next step when every set hit the top of the range at the same weight in both of the last two sessions", () => {
    const p = suggestProgression(ex(), [good("2026-11-02"), good("2026-10-26")]);
    expect(p).toMatchObject({ fromKg: 60, toKg: 62.5, key: "bench:62.5" });
    expect(p?.reason).toContain("10 reps on all 3 sets at 60 kg");
  });

  it("uses a step that suits the equipment, and none for bodyweight or bands", () => {
    expect(suggestProgression(ex({ equipment: "dumbbell" }), [good("a"), good("b")])?.toKg).toBe(62);
    expect(suggestProgression(ex({ equipment: "kettlebell" }), [good("a"), good("b")])?.toKg).toBe(64);
    for (const equipment of ["bodyweight", "band", "other"]) expect(suggestProgression(ex({ equipment }), [good("a"), good("b")])).toBeNull();
  });

  it("waits when any set fell short, the weight changed, or it was a grind", () => {
    expect(suggestProgression(ex(), [good("a"), session("b", set(60, 10), set(60, 9), set(60, 10))])).toBeNull();
    expect(suggestProgression(ex(), [good("a"), session("b", set(57.5, 10), set(57.5, 10))])).toBeNull();
    expect(suggestProgression(ex(), [session("a", set(60, 10, 10), set(60, 10), set(60, 10)), good("b")])).toBeNull();
    expect(suggestProgression(ex({ targetRpe: 7 }), [good("a"), good("b")])).toBeNull(); // an RPE 8 set is over a target of 7
  });

  it("needs two sessions with two or more sets at the working weight, and ignores warm-ups", () => {
    expect(suggestProgression(ex(), [good("a")])).toBeNull();
    expect(suggestProgression(ex(), [good("a"), session("b", set(60, 10))])).toBeNull();
    expect(suggestProgression(ex(), [good("a"), session("b", set(60, 10, null, true), set(60, 10, null, true))])).toBeNull();
  });

  it("does not suggest what the plan already asks for, or timed and other kinds of exercise", () => {
    expect(suggestProgression(ex({ targetLoadKg: 62.5 }), [good("a"), good("b")])).toBeNull();
    expect(suggestProgression(ex({ targetLoadKg: null }), [good("a"), good("b")])).not.toBeNull();
    expect(suggestProgression(ex({ exerciseType: "duration" }), [good("a"), good("b")])).toBeNull();
    expect(suggestProgression(ex({ reps: "AMRAP" }), [good("a"), good("b")])).toBeNull();
  });

  it("never suggests going down, however a session went", () => {
    const bad = session("a", set(60, 4), set(60, 3), set(60, 3));
    expect(suggestProgression(ex(), [bad, bad])).toBeNull();
  });

  it("lists suggestions by name", () => {
    const list = suggestProgressions([{ exercise: ex({ exerciseId: "z", name: "Zercher" }), recent: [good("a"), good("b")] }, { exercise: ex({ exerciseId: "a", name: "Arnold" }), recent: [good("a"), good("b")] }, { exercise: ex({ exerciseId: "n" }), recent: [] }]);
    expect(list.map((p) => p.name)).toEqual(["Arnold", "Zercher"]);
  });
});

describe("which plan rows an approval changes", () => {
  const tree: ProgramTree = {
    id: "p", name: "P", description: "", schedule_weekdays: [],
    weeks: [0, 1, 2].map((w) => ({ id: `w${w}`, name: null, days: [{ id: `d${w}`, name: "A", notes: "", exercises: [{ id: `r${w}-bench`, exercise_id: "bench", sets: 3, reps: "8-10", target_load_kg: 60, target_rpe: null, rest_seconds: 90, notes: "", superset_group: null }, { id: `r${w}-row`, exercise_id: "row", sets: 3, reps: "8", target_load_kg: null, target_rpe: null, rest_seconds: 90, notes: "", superset_group: null }] }] })),
  };
  it("is that exercise, from this week on", () => {
    expect(targetRowIds(tree, 1, "bench")).toEqual(["r1-bench", "r2-bench"]);
    expect(targetRowIds(tree, 0, "row")).toEqual(["r0-row", "r1-row", "r2-row"]);
    expect(targetRowIds(tree, 3, "bench")).toEqual([]);
  });
});
