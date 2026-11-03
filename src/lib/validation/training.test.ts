import { describe, expect, it } from "vitest";
import { assignProgramSchema, coachNoteSchema, createExerciseSchema, finishWorkoutSchema, programTreeSchema, requestExerciseSchema, startSessionSchema, workoutSetSchema } from "./training";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const exercise = (n: number) => ({
  id: id(n), exercise_id: id(900), sets: 3, reps: "8-10", target_load_kg: null, target_rpe: null, rest_seconds: 90, notes: "", superset_group: null,
});
const tree = (over: Record<string, unknown> = {}) => ({
  id: id(1), name: "Upper/Lower", description: "", schedule_weekdays: [0, 3],
  weeks: [{ id: id(2), name: null, days: [{ id: id(3), name: "Upper", notes: "", exercises: [exercise(4)] }] }],
  ...over,
});

describe("programTreeSchema", () => {
  it("accepts a valid tree", () => {
    expect(programTreeSchema.safeParse(tree()).success).toBe(true);
  });

  it("rejects bad prescriptions", () => {
    const bad = tree();
    bad.weeks[0].days[0].exercises[0].sets = 0;
    expect(programTreeSchema.safeParse(bad).success).toBe(false);
    const bad2 = tree();
    bad2.weeks[0].days[0].exercises[0].reps = "";
    expect(programTreeSchema.safeParse(bad2).success).toBe(false);
    const bad3 = tree();
    (bad3.weeks[0].days[0].exercises[0] as { target_rpe: number | null }).target_rpe = 11;
    expect(programTreeSchema.safeParse(bad3).success).toBe(false);
  });

  it("requires 1-52 weeks and unique ids", () => {
    expect(programTreeSchema.safeParse(tree({ weeks: [] })).success).toBe(false);
    const dup = tree();
    dup.weeks[0].days[0].exercises.push({ ...exercise(4) }); // same exercise row id twice
    expect(programTreeSchema.safeParse(dup).success).toBe(false);
  });

  it("validates the weekday schedule", () => {
    expect(programTreeSchema.safeParse(tree({ schedule_weekdays: [0, 0] })).success).toBe(false);
    expect(programTreeSchema.safeParse(tree({ schedule_weekdays: [7] })).success).toBe(false);
    expect(programTreeSchema.safeParse(tree({ schedule_weekdays: [] })).success).toBe(true);
  });

  it("trims names", () => {
    const parsed = programTreeSchema.parse(tree({ name: "  Strength Block  " }));
    expect(parsed.name).toBe("Strength Block");
  });
});

describe("assignProgramSchema", () => {
  it("coerces weekday checkboxes whether one or many are ticked", () => {
    const base = { program_id: id(1), client_id: id(2), start_date: "2026-11-09" };
    expect(assignProgramSchema.parse({ ...base, weekdays: ["0", "2", "4"] }).weekdays).toEqual([0, 2, 4]);
    expect(assignProgramSchema.parse({ ...base, weekdays: "3" }).weekdays).toEqual([3]);
    expect(assignProgramSchema.parse(base).weekdays).toEqual([]);
  });

  it("requires a real start date", () => {
    expect(assignProgramSchema.safeParse({ program_id: id(1), client_id: id(2), start_date: "2026-02-30" }).success).toBe(false);
  });
});

describe("createExerciseSchema", () => {
  it("accepts https video links only", () => {
    const base = { name: "Cable Row", muscle_group: "back", exercise_type: "weight_reps" };
    expect(createExerciseSchema.safeParse({ ...base, video_url: "https://youtu.be/abc" }).success).toBe(true);
    expect(createExerciseSchema.safeParse({ ...base, video_url: "http://example.com" }).success).toBe(false);
    expect(createExerciseSchema.safeParse({ ...base, video_url: "javascript:alert(1)" }).success).toBe(false);
    expect(createExerciseSchema.parse({ ...base, video_url: "" }).video_url).toBeUndefined();
  });

  it("only allows known muscle groups", () => {
    expect(createExerciseSchema.safeParse({ name: "x", muscle_group: "wings", exercise_type: "weight_reps" }).success).toBe(false);
  });

  it("every custom exercise must say how it is logged, and only in one of the seven ways", () => {
    expect(createExerciseSchema.safeParse({ name: "Plank Walk", muscle_group: "core" }).success).toBe(false);
    expect(createExerciseSchema.safeParse({ name: "Plank Walk", muscle_group: "core", exercise_type: "" }).success).toBe(false);
    expect(createExerciseSchema.safeParse({ name: "Plank Walk", muscle_group: "core", exercise_type: "reps_only" }).success).toBe(false);
    for (const t of ["weight_reps", "bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight", "duration", "distance_duration", "weight_duration"]) {
      expect(createExerciseSchema.safeParse({ name: "Plank Walk", muscle_group: "core", exercise_type: t }).success, t).toBe(true);
    }
  });
});

describe("finishWorkoutSchema", () => {
  const set = { exercise_id: id(1), program_exercise_id: null, position: 0, set_number: 1, reps: 8, weight_kg: 60, rpe: 8, is_warmup: false, note: "" };

  it("needs at least one set and bounded values", () => {
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [] }).success).toBe(false);
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [set] }).success).toBe(true);
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [{ ...set, weight_kg: 5000 }] }).success).toBe(false);
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [{ ...set, reps: 1.5 }] }).success).toBe(false);
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [{ ...set, rpe: 0 }] }).success).toBe(false);
  });

  it("allows blank weight/reps (e.g. bodyweight or skipped)", () => {
    expect(finishWorkoutSchema.safeParse({ session_id: id(2), notes: "", sets: [{ ...set, weight_kg: null, reps: null, rpe: null }] }).success).toBe(true);
  });
});

describe("startSessionSchema", () => {
  it("treats an empty day id as an ad-hoc workout", () => {
    expect(startSessionSchema.parse({ program_day_id: "" }).program_day_id).toBeUndefined();
    expect(startSessionSchema.parse({ program_day_id: id(5) }).program_day_id).toBe(id(5));
  });
});

describe("sets for every kind of exercise", () => {
  const set = { exercise_id: "00000000-0000-4000-8000-000000000001", program_exercise_id: null, position: 0, set_number: 1, reps: 8, weight_kg: 60, rpe: null, is_warmup: false, note: "" };
  it("an older set with no time, distance or type is a normal set", () => {
    const parsed = workoutSetSchema.parse(set);
    expect(parsed).toMatchObject({ set_type: "normal", duration_seconds: null, distance_m: null });
  });
  it("takes a time and a distance, within limits", () => {
    expect(workoutSetSchema.safeParse({ ...set, reps: null, weight_kg: null, duration_seconds: 75, distance_m: 5200 }).success).toBe(true);
    expect(workoutSetSchema.safeParse({ ...set, duration_seconds: 90_000 }).success).toBe(false);
    expect(workoutSetSchema.safeParse({ ...set, distance_m: 1_000_000 }).success).toBe(false);
    expect(workoutSetSchema.safeParse({ ...set, duration_seconds: 1.5 }).success).toBe(false);
  });
  it("knows four kinds of set and no others", () => {
    for (const t of ["normal", "warmup", "drop", "failure"]) expect(workoutSetSchema.safeParse({ ...set, set_type: t }).success, t).toBe(true);
    expect(workoutSetSchema.safeParse({ ...set, set_type: "superset" }).success).toBe(false);
  });
});

describe("the exercise library's other inputs", () => {
  it("a request needs a name, and a note stays short", () => {
    expect(requestExerciseSchema.safeParse({ name: "Sissy Squat" }).success).toBe(true);
    expect(requestExerciseSchema.safeParse({ name: "" }).success).toBe(false);
    expect(requestExerciseSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(requestExerciseSchema.safeParse({ name: "x", note: "y".repeat(501) }).success).toBe(false);
  });
  it("a coach's demo link must be https", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(coachNoteSchema.safeParse({ exercise_id: id, cues: "Brace", video_url: "https://vimeo.com/1" }).success).toBe(true);
    expect(coachNoteSchema.safeParse({ exercise_id: id, video_url: "http://vimeo.com/1" }).success).toBe(false);
    expect(coachNoteSchema.safeParse({ exercise_id: id, video_url: "" }).success).toBe(true);
  });
});
