import { describe, expect, it } from "vitest";
import type { LoggerData, LoggerExercise } from "@/lib/data/training";
import { describePrevious, draftExerciseNotes, draftStats, draftToSaveSets, effectiveRest, initialDraft, mergeDraft, normaliseSet, previousToDraft, rowSuggestion, type Draft, type ExerciseDraft } from "./draft";

const ex = (key: string, patch: Partial<LoggerExercise> = {}): LoggerExercise => ({
  key, exerciseId: `id-${key}`, name: key, equipment: "barbell", exerciseType: "weight_reps", muscleGroup: "quads", programExerciseId: `pe-${key}`, targetSets: 2, targetReps: "8", targetLoadKg: null, targetRpe: null, restSeconds: 120, notes: "", supersetGroup: null, priorBests: {}, sessionNote: "", skipped: false, cues: "", videoUrl: null, last: null, ...patch,
});
const data = (exercises: LoggerExercise[], saved: LoggerData["saved"] = []): LoggerData => ({ recentExerciseIds: [], favouriteExerciseIds: [], coachName: "Jordan", startedAt: "2026-11-04T09:00:00Z", description: "", completed: false, repeatOfTitle: null, sessionId: "s1", title: "Upper", performedOn: "2026-11-04", notes: "", exercises, saved, catalog: [] });
const withSets = (d: Draft, key: string, sets: Partial<ExerciseDraft["sets"][number]>[]): Draft => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? { ...e, sets: sets.map(normaliseSet) } : e)) });

describe("a workout draft", () => {
  it("starts from the plan: the right number of empty sets, the plan's name", () => {
    const d = initialDraft(data([ex("squat", { targetSets: 3 })]));
    expect(d.exercises[0].sets).toHaveLength(3);
    expect(d.exercises[0].sets.every((s) => !s.done && s.setType === "normal")).toBe(true);
    expect(d.title).toBe("Upper");
  });

  it("starts from what was already saved (editing a finished workout): sets come back ticked, with their kind, time and distance", () => {
    const d = initialDraft(data([ex("run", { exerciseType: "distance_duration" })], [{ exerciseId: "id-run", position: 0, setNumber: 1, reps: null, weightKg: null, rpe: null, isWarmup: false, setType: "drop", durationSeconds: 1800, distanceM: 5200 }]));
    expect(d.exercises[0].sets).toHaveLength(1);
    expect(d.exercises[0].sets[0]).toMatchObject({ done: true, setType: "drop", duration: "30:00", distance: "5.2" });
  });

  it("an older draft (a warm-up flag, no time or distance) loads as a modern one", () => {
    const old = { id: "x", weight: "60", reps: "8", rpe: "", done: true, warmup: true } as never;
    expect(normaliseSet(old)).toMatchObject({ setType: "warmup", duration: "", distance: "", done: true });
    expect(normaliseSet({ ...(old as object), warmup: false } as never).setType).toBe("normal");
  });

  it("merging keeps the plan from the server and the typed sets, notes and order from the person", () => {
    const fresh = initialDraft(data([ex("a"), ex("b")]));
    const stored: Partial<Draft> = { exercises: [{ ...fresh.exercises[1], sets: [{ id: "s", weight: "80", reps: "5", rpe: "", duration: "", distance: "", done: true, setType: "normal" }], sessionNote: "elbow tight", restOverride: 60 }, { ...fresh.exercises[0], sets: [] }], notes: "good day", title: "Upper (mine)" };
    const merged = mergeDraft(fresh, stored);
    expect(merged.exercises.map((e) => e.key)).toEqual(["b", "a"]);
    expect(merged.exercises[0]).toMatchObject({ sessionNote: "elbow tight", restOverride: 60 });
    expect(merged.exercises[0].sets[0].weight).toBe("80");
    expect(merged.exercises[0].restSeconds).toBe(120); // the coach's default stays the server's
    expect(merged.notes).toBe("good day");
    expect(merged.title).toBe("Upper (mine)");
  });
  it("merging adds exercises added on the fly, and ignores a broken draft", () => {
    const fresh = initialDraft(data([ex("a")]));
    const adhoc = { ...ex("adhoc-1"), sets: [] } as unknown as ExerciseDraft;
    expect(mergeDraft(fresh, { exercises: [fresh.exercises[0], adhoc] }).exercises.map((e) => e.key)).toEqual(["a", "adhoc-1"]);
    expect(mergeDraft(fresh, { exercises: "nope" } as never)).toBe(fresh);
    expect(mergeDraft(fresh, null)).toBe(fresh);
  });

  it("the rest is the client's override, else the coach's, else 90 seconds", () => {
    expect(effectiveRest({ restOverride: 45, restSeconds: 120 })).toBe(45);
    expect(effectiveRest({ restOverride: null, restSeconds: 120 })).toBe(120);
    expect(effectiveRest({ restOverride: null, restSeconds: null })).toBe(90);
    expect(effectiveRest({ restOverride: 0, restSeconds: 120 })).toBe(0);
  });
});

describe("what is saved", () => {
  it("sends only ticked sets, in order, with their kind (and the warm-up flag the older rules read)", () => {
    let d = initialDraft(data([ex("squat")]));
    d = withSets(d, "squat", [{ weight: "60", reps: "10", done: true, setType: "warmup" }, { weight: "100", reps: "5", done: true }, { weight: "100", reps: "4", done: false }, { weight: "80", reps: "8", done: true, setType: "drop" }]);
    const sets = draftToSaveSets(d);
    expect(sets.map((s) => [s.set_number, s.weight_kg, s.reps, s.set_type, s.is_warmup])).toEqual([[1, 60, 10, "warmup", true], [2, 100, 5, "normal", false], [3, 80, 8, "drop", false]]);
  });

  it("sends only the boxes the exercise type shows", () => {
    let d = initialDraft(data([ex("plank", { exerciseType: "duration" }), ex("run", { exerciseType: "distance_duration" }), ex("pushup", { exerciseType: "bodyweight_reps" })]));
    d = withSets(d, "plank", [{ weight: "20", reps: "30", rpe: "8", duration: "1:15", distance: "2", done: true }]);
    d = withSets(d, "run", [{ duration: "30:00", distance: "5,2", done: true }]);
    d = withSets(d, "pushup", [{ weight: "20", reps: "12", duration: "40", done: true }]);
    const [plank, run, pushup] = draftToSaveSets({ ...d, trackRpe: true });
    expect(plank).toMatchObject({ reps: null, weight_kg: null, rpe: null, duration_seconds: 75, distance_m: null });
    expect(run).toMatchObject({ reps: null, duration_seconds: 1800, distance_m: 5200 });
    expect(pushup).toMatchObject({ reps: 12, weight_kg: null, duration_seconds: null });
  });

  it("leaves out skipped exercises, but tells the server they were skipped and any note", () => {
    let d = initialDraft(data([ex("a"), ex("b")]));
    d = withSets(d, "a", [{ weight: "50", reps: "8", done: true }]);
    d = withSets(d, "b", [{ weight: "50", reps: "8", done: true }]);
    d = { ...d, exercises: d.exercises.map((e) => (e.key === "b" ? { ...e, skipped: true, sessionNote: " busy gym " } : e.key === "a" ? { ...e, sessionNote: "felt good" } : e)) };
    expect(draftToSaveSets(d).map((s) => s.exercise_id)).toEqual(["id-a"]);
    expect(draftExerciseNotes(d)).toEqual([{ exercise_id: "id-a", note: "felt good", skipped: false }, { exercise_id: "id-b", note: "busy gym", skipped: true }]);
  });

  it("works out the finish screen's numbers from the ticked sets only", () => {
    let d = initialDraft(data([ex("squat")]));
    d = withSets(d, "squat", [{ weight: "100", reps: "5", done: true }, { weight: "100", reps: "5", done: false }, { weight: "60", reps: "10", done: true, setType: "warmup" }]);
    const { sets, exercises } = draftStats(d);
    expect(sets).toHaveLength(2);
    expect(exercises.get("id-squat")?.type).toBe("weight_reps");
  });
});

describe("the PREVIOUS column", () => {
  it("shows last time's set in the type's own words", () => {
    expect(describePrevious("weight_reps", { weightKg: 60, reps: 8 })).toBe("60 kg × 8");
    expect(describePrevious("bodyweight_reps", { weightKg: null, reps: 12 })).toBe("12 reps");
    expect(describePrevious("duration", { weightKg: null, reps: null, durationSeconds: 75 })).toBe("1:15");
    expect(describePrevious("distance_duration", { weightKg: null, reps: null, durationSeconds: 1800, distanceM: 5200 })).toBe("5.2 km 30:00");
    expect(describePrevious("weight_reps", undefined)).toBe("–");
  });

  it("has a compact form for the narrow column", () => {
    expect(describePrevious("weight_reps", { weightKg: 57.5, reps: 8 }, true)).toBe("57.5×8");
    expect(describePrevious("bodyweight_reps", { weightKg: null, reps: 12 }, true)).toBe("12");
    expect(describePrevious("duration", { weightKg: null, reps: null, durationSeconds: 75 }, true)).toBe("1:15");
    expect(describePrevious("weight_reps", undefined)).toBe("–");
  });
  it("copies the values into the boxes the type shows, and no others", () => {
    expect(previousToDraft("weight_reps", { weightKg: 60, reps: 8 })).toEqual({ weight: "60", reps: "8" });
    expect(previousToDraft("duration", { weightKg: 20, reps: 5, durationSeconds: 90 })).toEqual({ duration: "1:30" });
    expect(previousToDraft("distance_duration", { weightKg: null, reps: null, durationSeconds: 1800, distanceM: 5200 })).toEqual({ duration: "30:00", distance: "5.2" });
  });
});

describe("the grey suggestion in a set row", () => {
  const bench = { exerciseType: "weight_reps" as const, targetLoadKg: 60, targetReps: "6-8" };

  it("is that same set last time", () => {
    expect(rowSuggestion(bench, { weightKg: 57.5, reps: 7 })).toMatchObject({ weight: "57.5", reps: "7" });
  });

  it("with nothing under Previous it borrows no other set: only the coach's target, or nothing", () => {
    expect(rowSuggestion(bench, undefined)).toMatchObject({ weight: "60", reps: "6-8" });
    expect(rowSuggestion({ ...bench, targetLoadKg: null, targetReps: "" }, undefined)).toEqual({ weight: "", reps: "", duration: "", distance: "" });
  });

  it("reads a timed plan's reps box as the time", () => {
    expect(rowSuggestion({ exerciseType: "duration", targetLoadKg: null, targetReps: "0:45" }, undefined).duration).toBe("0:45");
  });
});

