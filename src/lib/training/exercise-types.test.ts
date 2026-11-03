import { describe, expect, it } from "vitest";
import { EXERCISE_TYPES, TYPE_SPECS, formatDistance, formatDuration, guessExerciseType, isSetComplete, parseDuration, parseKm, setProblem, setVolumeKg, type SetValues } from "./exercise-types";

const v = (p: Partial<SetValues>): SetValues => ({ weightKg: null, reps: null, durationSeconds: null, distanceM: null, ...p });

describe("every exercise type says which boxes a set shows and which records it can set", () => {
  it("has a spec for all seven types, each with at least one box and one record", () => {
    expect(EXERCISE_TYPES).toHaveLength(7);
    for (const t of EXERCISE_TYPES) {
      expect(TYPE_SPECS[t].fields.length, t).toBeGreaterThan(0);
      expect(TYPE_SPECS[t].prTypes.length, t).toBeGreaterThan(0);
      expect(TYPE_SPECS[t].label.length).toBeGreaterThan(3);
    }
  });
  it("the columns are the ones the brief names", () => {
    expect(TYPE_SPECS.weight_reps.fields).toEqual(["weight", "reps"]);
    expect(TYPE_SPECS.bodyweight_reps.fields).toEqual(["reps"]);
    expect(TYPE_SPECS.weighted_bodyweight).toMatchObject({ fields: ["weight", "reps"], weightMeaning: "added" });
    expect(TYPE_SPECS.assisted_bodyweight).toMatchObject({ fields: ["weight", "reps"], weightMeaning: "assistance" });
    expect(TYPE_SPECS.duration.fields).toEqual(["duration"]);
    expect(TYPE_SPECS.distance_duration.fields).toEqual(["distance", "duration"]);
    expect(TYPE_SPECS.weight_duration.fields).toEqual(["weight", "duration"]);
  });
});

describe("what counts as a logged set", () => {
  it("reps decide it for the rep-based types, with or without a weight", () => {
    for (const t of ["weight_reps", "bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight"] as const) {
      expect(isSetComplete(t, v({ reps: 8 })), t).toBe(true);
      expect(isSetComplete(t, v({ weightKg: 50 })), t).toBe(false);
      expect(isSetComplete(t, v({ reps: 0 })), t).toBe(false);
    }
  });
  it("time decides it for time-based types; distance or time for a run", () => {
    expect(isSetComplete("duration", v({ durationSeconds: 45 }))).toBe(true);
    expect(isSetComplete("duration", v({ reps: 10 }))).toBe(false);
    expect(isSetComplete("weight_duration", v({ weightKg: 40, durationSeconds: 30 }))).toBe(true);
    expect(isSetComplete("distance_duration", v({ distanceM: 5000 }))).toBe(true);
    expect(isSetComplete("distance_duration", v({ durationSeconds: 1800 }))).toBe(true);
    expect(isSetComplete("distance_duration", v({}))).toBe(false);
  });
  it("is honest about what can't be saved", () => {
    expect(setProblem("weight_reps", v({ reps: 8, weightKg: 60 }))).toBeNull();
    expect(setProblem("weight_reps", v({ reps: 8.5 }))).toMatch(/whole number/);
    expect(setProblem("weight_reps", v({ reps: 8, weightKg: 1200 }))).toMatch(/1000 kg/);
    expect(setProblem("duration", v({ durationSeconds: 90_000 }))).toMatch(/24 hours/);
    expect(setProblem("distance_duration", v({ distanceM: 1_000_000 }))).toMatch(/999 km/);
    // A box the type doesn't show is not judged.
    expect(setProblem("bodyweight_reps", v({ reps: 10, weightKg: 5000 }))).toBeNull();
  });
});

describe("volume", () => {
  it("is kg x reps only where that means something", () => {
    expect(setVolumeKg("weight_reps", v({ weightKg: 60, reps: 8 }))).toBe(480);
    expect(setVolumeKg("weighted_bodyweight", v({ weightKg: 10, reps: 6 }))).toBe(60);
    for (const t of ["bodyweight_reps", "assisted_bodyweight", "duration", "distance_duration", "weight_duration"] as const) expect(setVolumeKg(t, v({ weightKg: 60, reps: 8, durationSeconds: 30 })), t).toBe(0);
  });
});

describe("time and distance as people type and read them", () => {
  it("parses the ways people write a time", () => {
    expect(parseDuration("90")).toBe(90);
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("12:05")).toBe(725);
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(parseDuration("1m30s")).toBe(90);
    expect(parseDuration("45s")).toBe(45);
    expect(parseDuration("1h 02m")).toBe(3720);
    expect(parseDuration("2 min")).toBe(120);
    for (const bad of ["", "abc", "1:99", "-5"]) expect(parseDuration(bad), bad).toBeNull();
  });
  it("shows seconds as a clock", () => {
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(3723)).toBe("1:02:03");
    expect(parseDuration(formatDuration(725))).toBe(725);
  });
  it("reads kilometres typed in (with a comma too) and shows metres or kilometres", () => {
    expect(parseKm("5")).toBe(5000);
    expect(parseKm("5,2")).toBe(5200);
    expect(parseKm("0.8")).toBe(800);
    expect(parseKm("")).toBeNull();
    expect(parseKm("far")).toBeNull();
    expect(formatDistance(5200)).toBe("5.2 km");
    expect(formatDistance(800)).toBe("800 m");
  });
});

describe("a sensible type to start from", () => {
  it.each([
    [{ name: "Barbell Bench Press", equipment: "barbell" }, "weight_reps"],
    [{ name: "Push-Up", equipment: "body only" }, "bodyweight_reps"],
    [{ name: "Chin-Up", equipment: "bodyweight" }, "bodyweight_reps"],
    [{ name: "Weighted Pull-Up", equipment: "body only" }, "weighted_bodyweight"],
    [{ name: "Assisted Pull-Up", equipment: "machine" }, "assisted_bodyweight"],
    [{ name: "Plank", equipment: "body only" }, "duration"],
    [{ name: "Hamstring Stretch", equipment: "body only", category: "stretching" }, "duration"],
    [{ name: "Treadmill Run", equipment: "machine", category: "cardio" }, "distance_duration"],
    [{ name: "Rowing Machine", equipment: "machine", category: "cardio" }, "distance_duration"],
    [{ name: "Farmer's Walk", equipment: "dumbbell" }, "weight_duration"],
    [{ name: "Sled Push", equipment: "other" }, "weight_duration"],
    [{ name: "Goblet Squat", equipment: "kettlebell" }, "weight_reps"],
    [{ name: "Mystery Move" }, "weight_reps"],
  ] as const)("%j -> %s", (x, expected) => {
    expect(guessExerciseType(x)).toBe(expected);
  });
});
