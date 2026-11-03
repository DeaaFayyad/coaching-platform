import { describe, expect, it } from "vitest";
import { describePr, describeRecord, detectPrs, estimate1RM, foldBests, groupRecordsByExercise, type LoggedSet } from "./pr";

const SQUAT = "ex-squat";
const PULLUP = "ex-pullup";
const bodyweight = (id: string) => id === PULLUP;
const set = (exerciseId: string, weightKg: number | null, reps: number | null, isWarmup = false): LoggedSet => ({ exerciseId, weightKg, reps, isWarmup });

describe("estimate1RM (Epley)", () => {
  it("computes w x (1 + reps/30), rounded to 0.1 kg", () => {
    expect(estimate1RM(100, 5)).toBe(116.7);
    expect(estimate1RM(60, 10)).toBe(80);
    expect(estimate1RM(100, 12)).toBe(140);
  });

  it("treats a single as its own 1RM", () => {
    expect(estimate1RM(140, 1)).toBe(140);
  });

  it("refuses estimates that aren't meaningful", () => {
    expect(estimate1RM(100, 13)).toBeNull(); // beyond 12 reps
    expect(estimate1RM(100, 0)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(-5, 5)).toBeNull();
    expect(estimate1RM(100, 2.5)).toBeNull();
  });
});

describe("detectPrs", () => {
  it("records a baseline (not a celebrated PR) the first time an exercise is logged", () => {
    const prs = detectPrs([set(SQUAT, 100, 5)], {}, bodyweight);
    expect(prs).toEqual([
      { exerciseId: SQUAT, type: "max_weight", value: 100, previousValue: null, isBaseline: true },
      { exerciseId: SQUAT, type: "est_1rm", value: 116.7, previousValue: null, isBaseline: true },
      { exerciseId: SQUAT, type: "best_set_volume", value: 500, previousValue: null, isBaseline: true },
    ]);
  });

  it("flags a real PR only when it strictly beats the previous best", () => {
    const prior = { [SQUAT]: { max_weight: 100, est_1rm: 116.7, best_set_volume: 500 } };
    const better = detectPrs([set(SQUAT, 102.5, 5)], prior, bodyweight);
    expect(better.map((p) => [p.type, p.value, p.previousValue, p.isBaseline])).toEqual([
      ["max_weight", 102.5, 100, false],
      ["est_1rm", 119.6, 116.7, false],
      ["best_set_volume", 512.5, 500, false],
    ]);

    expect(detectPrs([set(SQUAT, 100, 5)], prior, bodyweight)).toEqual([]); // a tie is not a PR
    expect(detectPrs([set(SQUAT, 95, 5)], prior, bodyweight)).toEqual([]);
  });

  it("can set an e1RM PR without a max-weight PR (more reps at a lighter weight)", () => {
    const prior = { [SQUAT]: { max_weight: 120, est_1rm: 130, best_set_volume: 9999 } };
    const prs = detectPrs([set(SQUAT, 110, 8)], prior, bodyweight);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ type: "est_1rm", value: 139.3, previousValue: 130, isBaseline: false });
  });

  it("takes the best set of the session, not every set", () => {
    const prs = detectPrs([set(SQUAT, 80, 8), set(SQUAT, 100, 3), set(SQUAT, 90, 5)], { [SQUAT]: { max_weight: 70, est_1rm: 80, best_set_volume: 100 } }, bodyweight);
    expect(prs.filter((p) => p.type === "max_weight")).toHaveLength(1);
    expect(prs.find((p) => p.type === "max_weight")?.value).toBe(100);
    expect(prs.find((p) => p.type === "est_1rm")?.value).toBe(110); // 100 x (1 + 3/30)
  });

  it("ignores warm-up sets entirely", () => {
    const prs = detectPrs([set(SQUAT, 200, 5, true)], {}, bodyweight);
    expect(prs).toEqual([]);
  });

  it("ignores sets with no usable reps or weight", () => {
    expect(detectPrs([set(SQUAT, 100, null), set(SQUAT, 100, 0), set(SQUAT, null, 5)], {}, bodyweight)).toEqual([]);
  });

  it("skips est_1rm above 12 reps but still counts max_weight", () => {
    const prs = detectPrs([set(SQUAT, 40, 15)], {}, bodyweight);
    expect(prs.map((p) => p.type)).toEqual(["max_weight", "best_set_volume"]);
  });

  it("tracks max reps for unweighted bodyweight exercises only", () => {
    const prs = detectPrs([set(PULLUP, null, 8), set(PULLUP, 0, 10)], { [PULLUP]: { max_reps: 8 } }, bodyweight);
    expect(prs).toEqual([{ exerciseId: PULLUP, type: "max_reps", value: 10, previousValue: 8, isBaseline: false }]);
    // The same unweighted sets on a non-bodyweight exercise mean "weight not logged": nothing to record.
    expect(detectPrs([set(SQUAT, null, 10)], {}, bodyweight)).toEqual([]);
  });

  it("treats added weight on a bodyweight exercise as a weighted lift", () => {
    const prs = detectPrs([set(PULLUP, 10, 5)], {}, bodyweight);
    expect(prs.map((p) => p.type)).toEqual(["max_weight", "est_1rm"]);
  });

  it("handles several exercises, keeping first-seen order", () => {
    const prs = detectPrs([set(PULLUP, null, 6), set(SQUAT, 100, 1)], {}, bodyweight);
    expect(prs.map((p) => `${p.exerciseId}:${p.type}`)).toEqual([`${PULLUP}:max_reps`, `${SQUAT}:max_weight`, `${SQUAT}:est_1rm`, `${SQUAT}:best_set_volume`]);
  });

  it("rounds weights to 2dp so 0.001 kg differences don't create PRs", () => {
    const prior = { [SQUAT]: { max_weight: 100 } };
    expect(detectPrs([set(SQUAT, 100.004, 1)], prior, bodyweight).filter((p) => p.type === "max_weight")).toEqual([]);
  });
});

describe("foldBests", () => {
  it("keeps the highest value per exercise and type", () => {
    const folded = foldBests([
      { exercise_id: "a", type: "max_weight", value: 90 },
      { exercise_id: "a", type: "max_weight", value: 100 },
      { exercise_id: "a", type: "est_1rm", value: 120 },
      { exercise_id: "b", type: "max_reps", value: 12 },
    ]);
    expect(folded).toEqual({ a: { max_weight: 100, est_1rm: 120 }, b: { max_reps: 12 } });
  });
});

describe("describePr", () => {
  it("formats in metric", () => {
    expect(describePr("max_weight", 102.5)).toBe("Heaviest lift: 102.5 kg");
    expect(describePr("est_1rm", 119.2)).toBe("Estimated 1RM: 119.2 kg");
    expect(describePr("max_reps", 12)).toBe("Most reps: 12");
  });
});

describe("recent records, one row per exercise", () => {
  const rows = [
    { exerciseId: "squat", type: "est_1rm" as const, value: 68, achievedOn: "2026-10-27" },
    { exerciseId: "squat", type: "max_weight" as const, value: 60, achievedOn: "2026-10-27" },
    { exerciseId: "bench", type: "max_weight" as const, value: 35, achievedOn: "2026-10-20" },
    { exerciseId: "squat", type: "est_1rm" as const, value: 65, achievedOn: "2026-10-13" },
    { exerciseId: "pullup", type: "max_reps" as const, value: 9, achievedOn: "2026-10-06" },
  ];

  it("lists each exercise once, with the heaviest lift and the estimated 1RM together, newest first", () => {
    const g = groupRecordsByExercise(rows);
    expect(g.map((x) => x.exerciseId)).toEqual(["squat", "bench", "pullup"]);
    expect(g[0]).toEqual({ exerciseId: "squat", achievedOn: "2026-10-27", maxWeight: 60, est1rm: 68, maxReps: null });
    expect(g[1]).toMatchObject({ maxWeight: 35, est1rm: null });
  });

  it("takes the newest value of each kind when there are several", () => {
    expect(groupRecordsByExercise(rows)[0].est1rm).toBe(68); // not the older 65
  });

  it("describes a row in words a person would use", () => {
    expect(describeRecord({ maxWeight: 60, est1rm: 68, maxReps: null })).toBe("Heaviest 60 kg · Est. 1RM 68 kg");
    expect(describeRecord({ maxWeight: null, est1rm: null, maxReps: 9 })).toBe("Most reps 9");
    expect(describeRecord({ maxWeight: 102.5, est1rm: null, maxReps: null })).toBe("Heaviest 102.5 kg");
  });
});

// --- exercise types (PLAN-v3 Part 3) ----------------------------------------------------------------------------------

import { isBetter, type PrType } from "./pr";
import type { ExerciseType } from "./exercise-types";

const typed = (m: Record<string, ExerciseType>) => (id: string) => m[id] ?? "weight_reps";
const full = (exerciseId: string, p: Partial<LoggedSet>): LoggedSet => ({ exerciseId, weightKg: null, reps: null, isWarmup: false, durationSeconds: null, distanceM: null, ...p });
const kinds = (prs: ReturnType<typeof detectPrs>) => prs.map((p) => `${p.type}:${p.value}`);

describe("records for each kind of exercise", () => {
  it("weight and reps: heaviest, estimated 1RM and best set", () => {
    const prs = detectPrs([full("bench", { weightKg: 80, reps: 5 })], {}, typed({}));
    expect(kinds(prs)).toEqual(["max_weight:80", "est_1rm:93.3", "best_set_volume:400"]);
  });

  it("best set volume can be a record on its own, when the heaviest and the estimate are not", () => {
    const prior = { bench: { max_weight: 100, est_1rm: 120, best_set_volume: 400 } };
    const prs = detectPrs([full("bench", { weightKg: 70, reps: 8 })], prior, typed({}));
    expect(prs.map((p) => [p.type, p.value, p.isBaseline])).toEqual([["best_set_volume", 560, false]]);
  });

  it("bodyweight reps: most reps only", () => {
    expect(kinds(detectPrs([full("pushup", { reps: 20 })], {}, typed({ pushup: "bodyweight_reps" })))).toEqual(["max_reps:20"]);
  });

  it("weighted bodyweight: added load, best set and most reps, but no estimated 1RM (the body's weight is unknown)", () => {
    const prs = detectPrs([full("wpu", { weightKg: 10, reps: 6 }), full("wpu", { weightKg: 5, reps: 10 })], {}, typed({ wpu: "weighted_bodyweight" }));
    expect(kinds(prs).sort()).toEqual(["best_set_volume:60", "max_reps:10", "max_weight:10"]);
    expect(prs.some((p) => p.type === "est_1rm")).toBe(false);
  });

  it("weighted bodyweight with nothing added still counts reps", () => {
    expect(kinds(detectPrs([full("wpu", { weightKg: null, reps: 12 })], {}, typed({ wpu: "weighted_bodyweight" })))).toEqual(["max_reps:12"]);
  });

  it("assisted bodyweight: LESS assistance is the record, and more reps", () => {
    const type = typed({ apu: "assisted_bodyweight" });
    const prior = { apu: { min_assist: 30, max_reps: 6 } };
    const better = detectPrs([full("apu", { weightKg: 25, reps: 5 }), full("apu", { weightKg: 30, reps: 7 })], prior, type);
    expect(better.map((p) => [p.type, p.value, p.previousValue])).toEqual([["max_reps", 7, 6], ["min_assist", 25, 30]]);
    // More assistance than before is not a record, however many reps.
    expect(detectPrs([full("apu", { weightKg: 35, reps: 5 })], prior, type)).toEqual([]);
    // Unassisted is the best there is.
    expect(detectPrs([full("apu", { weightKg: 0, reps: 1 })], prior, type).map((p) => [p.type, p.value])).toEqual([["min_assist", 0]]);
  });

  it("assisted bodyweight with no assistance recorded does not invent a record", () => {
    expect(kinds(detectPrs([full("apu", { weightKg: null, reps: 5 })], {}, typed({ apu: "assisted_bodyweight" })))).toEqual(["max_reps:5"]);
  });

  it("duration: the longest time", () => {
    const type = typed({ plank: "duration" });
    expect(kinds(detectPrs([full("plank", { durationSeconds: 45 }), full("plank", { durationSeconds: 75 })], {}, type))).toEqual(["max_duration:75"]);
    expect(detectPrs([full("plank", { durationSeconds: 60 })], { plank: { max_duration: 75 } }, type)).toEqual([]);
    expect(detectPrs([full("plank", { durationSeconds: 80 })], { plank: { max_duration: 75 } }, type)[0]).toMatchObject({ type: "max_duration", value: 80, previousValue: 75, isBaseline: false });
  });

  it("distance and time: the furthest and the longest", () => {
    const prs = detectPrs([full("run", { distanceM: 5000, durationSeconds: 1500 }), full("run", { distanceM: 3000, durationSeconds: 2000 })], {}, typed({ run: "distance_duration" }));
    expect(kinds(prs).sort()).toEqual(["max_distance:5000", "max_duration:2000"]);
  });

  it("weight and time: the heaviest carry and the longest", () => {
    const prs = detectPrs([full("carry", { weightKg: 40, durationSeconds: 30 })], {}, typed({ carry: "weight_duration" }));
    expect(kinds(prs).sort()).toEqual(["max_duration:30", "max_weight:40"]);
  });

  it("a warm-up never sets a record, whatever the type", () => {
    for (const [id, type, set] of [["a", "duration", { durationSeconds: 90 }], ["b", "weighted_bodyweight", { weightKg: 20, reps: 5 }], ["c", "distance_duration", { distanceM: 9000 }]] as const) {
      expect(detectPrs([full(id, { ...set, isWarmup: true })], {}, typed({ [id]: type }))).toEqual([]);
    }
  });

  it("ignores boxes the type does not use", () => {
    expect(detectPrs([full("plank", { reps: 30, weightKg: 20 })], {}, typed({ plank: "duration" }))).toEqual([]);
  });

  it("still accepts the older 'is it bodyweight' callback", () => {
    expect(kinds(detectPrs([full("pushup", { reps: 15 })], {}, (id) => id === "pushup"))).toEqual(["max_reps:15"]);
  });
});

describe("which direction is better", () => {
  it("is lower for assistance and higher for everything else", () => {
    expect(isBetter("min_assist", 20, 25)).toBe(true);
    expect(isBetter("min_assist", 25, 25)).toBe(false);
    for (const t of ["max_weight", "est_1rm", "max_reps", "best_set_volume", "max_duration", "max_distance"] as PrType[]) expect(isBetter(t, 6, 5), t).toBe(true);
  });
  it("folds the ledger with that direction in mind", () => {
    expect(foldBests([{ exercise_id: "a", type: "min_assist", value: 30 }, { exercise_id: "a", type: "min_assist", value: 20 }, { exercise_id: "a", type: "min_assist", value: 25 }])).toEqual({ a: { min_assist: 20 } });
  });
});

describe("how records read", () => {
  it("describes every kind in words", () => {
    expect(describePr("best_set_volume", 560)).toBe("Best set: 560 kg lifted");
    expect(describePr("max_duration", 75)).toBe("Longest time: 1:15");
    expect(describePr("max_distance", 5200)).toBe("Furthest: 5.2 km");
    expect(describePr("max_distance", 800)).toBe("Furthest: 800 m");
    expect(describePr("min_assist", 20)).toBe("Least assistance: 20 kg");
  });
  it("shows time, distance and assistance records for an exercise", () => {
    const rows = groupRecordsByExercise([
      { exerciseId: "run", type: "max_distance", value: 5200, achievedOn: "2026-11-02" },
      { exerciseId: "run", type: "max_duration", value: 1800, achievedOn: "2026-11-02" },
    ]);
    expect(describeRecord(rows[0])).toBe("Longest 30:00 · Furthest 5.2 km");
    expect(describeRecord({ maxWeight: null, est1rm: null, maxReps: 8, minAssist: 15 })).toBe("Most reps 8 · Least assistance 15 kg");
  });
});
