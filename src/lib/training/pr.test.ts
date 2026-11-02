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
    ]);
  });

  it("flags a real PR only when it strictly beats the previous best", () => {
    const prior = { [SQUAT]: { max_weight: 100, est_1rm: 116.7 } };
    const better = detectPrs([set(SQUAT, 102.5, 5)], prior, bodyweight);
    expect(better.map((p) => [p.type, p.value, p.previousValue, p.isBaseline])).toEqual([
      ["max_weight", 102.5, 100, false],
      ["est_1rm", 119.6, 116.7, false],
    ]);

    expect(detectPrs([set(SQUAT, 100, 5)], prior, bodyweight)).toEqual([]); // a tie is not a PR
    expect(detectPrs([set(SQUAT, 95, 5)], prior, bodyweight)).toEqual([]);
  });

  it("can set an e1RM PR without a max-weight PR (more reps at a lighter weight)", () => {
    const prior = { [SQUAT]: { max_weight: 120, est_1rm: 130 } };
    const prs = detectPrs([set(SQUAT, 110, 8)], prior, bodyweight);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ type: "est_1rm", value: 139.3, previousValue: 130, isBaseline: false });
  });

  it("takes the best set of the session, not every set", () => {
    const prs = detectPrs([set(SQUAT, 80, 8), set(SQUAT, 100, 3), set(SQUAT, 90, 5)], { [SQUAT]: { max_weight: 70, est_1rm: 80 } }, bodyweight);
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
    expect(prs.map((p) => p.type)).toEqual(["max_weight"]);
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
    expect(prs.map((p) => `${p.exerciseId}:${p.type}`)).toEqual([`${PULLUP}:max_reps`, `${SQUAT}:max_weight`, `${SQUAT}:est_1rm`]);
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
