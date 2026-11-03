import { describe, expect, it } from "vitest";
import { BAR_CHOICES_KG, DEFAULT_PLATE_CONFIG, describePlan, parsePlateConfig, platesFor } from "./plates";
import { bestOfSession, buildRecords, type HistorySet } from "./records";
import { describeWorkoutTime, muscleVolume, sessionTotals, workoutSeconds, type StatExercise, type StatSet } from "./session-stats";
import { livePrCheck, livePrMessage } from "./pr-live";

describe("plate calculator", () => {
  it("loads 82.5 kg on a 20 kg bar as 25 + 5 + 1.25 each side", () => {
    const p = platesFor(82.5);
    expect(p.perSide).toEqual([{ plate: 25, count: 1 }, { plate: 5, count: 1 }, { plate: 1.25, count: 1 }]);
    expect(p.loadedKg).toBe(82.5);
    expect(p.shortByKg).toBe(0);
    expect(describePlan(p, 20)).toBe("20 kg bar + 25 + 5 + 1.25 kg each side");
  });
  it("uses several of one plate, biggest first", () => {
    expect(platesFor(140).perSide).toEqual([{ plate: 25, count: 2 }, { plate: 10, count: 1 }]);
    expect(describePlan(platesFor(140), 20)).toBe("20 kg bar + 2 × 25 + 10 kg each side");
  });
  it("is exact with fractions (no floating drift)", () => {
    for (const kg of [22.5, 42.5, 82.5, 101, 142.5]) {
      expect(platesFor(kg).loadedKg, String(kg)).toBe(kg);
      expect(platesFor(kg).shortByKg, String(kg)).toBe(0);
    }
  });
  it("says so and offers the nearest weights when the target can't be made", () => {
    const p = platesFor(21.25);
    expect(p.shortByKg).toBe(0.25);
    expect(p.loadedKg).toBe(21);
    const q = platesFor(20.7, { barKg: 20, plates: [25, 20, 10, 5, 2.5] });
    expect(q.loadedKg).toBe(20);
    expect(q.nearest).toEqual({ below: 20, above: 25 });
    expect(q.shortByKg).toBeCloseTo(0.7);
  });
  it("handles the empty bar, a lighter bar, and nonsense", () => {
    expect(platesFor(20).perSide).toEqual([]);
    expect(describePlan(platesFor(20), 20)).toBe("Just the 20 kg bar.");
    expect(platesFor(15).belowBar).toBe(true);
    expect(describePlan(platesFor(15), 20)).toMatch(/lighter than the 20 kg bar/);
    expect(platesFor(15, { barKg: 15, plates: [5, 2.5] }).perSide).toEqual([]);
    expect(platesFor(Number.NaN).perSide).toEqual([]);
    expect(platesFor(-5).perSide).toEqual([]);
  });
  it("uses the plates you have: no 25s means more 20s", () => {
    expect(platesFor(100, { barKg: 20, plates: [20, 10, 5, 2.5, 1.25] }).perSide).toEqual([{ plate: 20, count: 2 }]);
    expect(platesFor(100, { barKg: 20, plates: [10, 5] }).perSide).toEqual([{ plate: 10, count: 4 }]);
  });
  it("keeps a stored setup only when it is sensible", () => {
    expect(parsePlateConfig(null)).toEqual(DEFAULT_PLATE_CONFIG);
    expect(parsePlateConfig({ barKg: 15, plates: [10, 5, 5, -3, "x", 1000] })).toEqual({ barKg: 15, plates: [10, 5] });
    expect(parsePlateConfig({ barKg: 900, plates: [] })).toEqual(DEFAULT_PLATE_CONFIG);
    expect(BAR_CHOICES_KG).toContain(20);
  });
});

const ex = (id: string, name: string, group: string, type: StatExercise["type"] = "weight_reps"): [string, StatExercise] => [id, { id, name, muscleGroup: group, type }];
const EXS = new Map<string, StatExercise>([ex("sq", "Squat", "quads"), ex("bp", "Bench", "chest"), ex("pu", "Push-Up", "chest", "bodyweight_reps"), ex("pl", "Plank", "core", "duration")]);
const set = (exerciseId: string, weightKg: number | null, reps: number | null, extra: Partial<StatSet> = {}): StatSet => ({ exerciseId, weightKg, reps, isWarmup: false, ...extra });

describe("a finished workout's numbers", () => {
  const sets: StatSet[] = [set("sq", 100, 5), set("sq", 100, 5), set("sq", 60, 8, { isWarmup: true }), set("bp", 80, 8), set("pu", null, 20), set("pl", null, null, { durationSeconds: 60 })];
  it("counts working sets, reps and kg lifted; warm-ups and bodyweight add no volume", () => {
    expect(sessionTotals(sets, EXS)).toEqual({ sets: 5, reps: 38, volumeKg: 1640, durationSeconds: 60, distanceM: 0 });
  });
  it("ignores sets with nothing in them", () => {
    expect(sessionTotals([set("sq", null, null), set("sq", 50, 0)], EXS).sets).toBe(0);
  });
  it("groups work by muscle, biggest first", () => {
    expect(muscleVolume(sets, EXS)).toEqual([
      { group: "chest", sets: 2, volumeKg: 640 },
      { group: "quads", sets: 2, volumeKg: 1000 },
      { group: "core", sets: 1, volumeKg: 0 },
    ].sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg || a.group.localeCompare(b.group)));
    expect(muscleVolume([], EXS)).toEqual([]);
  });
  it("tells the time in words", () => {
    expect(workoutSeconds("2026-11-04T09:00:00Z", "2026-11-04T10:05:30Z")).toBe(3930);
    expect(workoutSeconds("2026-11-04T10:00:00Z", "2026-11-04T09:00:00Z")).toBe(0);
    expect(describeWorkoutTime(3930)).toBe("1 h 05 min");
    expect(describeWorkoutTime(2520)).toBe("42 min");
    expect(describeWorkoutTime(200)).toBe("3 min 20 s");
    expect(describeWorkoutTime(45)).toBe("45 s");
  });
});

describe("records from history", () => {
  const h = (sessionId: string, on: string, weightKg: number | null, reps: number | null, extra: Partial<HistorySet> = {}): HistorySet => ({ exerciseId: "sq", sessionId, performedOn: on, weightKg, reps, isWarmup: false, ...extra });
  const hist: HistorySet[] = [
    h("s1", "2026-10-01", 100, 5), h("s1", "2026-10-01", 100, 5), h("s1", "2026-10-01", 60, 10, { isWarmup: true }),
    h("s2", "2026-10-08", 105, 3), h("s2", "2026-10-08", 90, 8),
    h("s3", "2026-10-15", 100, 5), h("s3", "2026-10-15", 110, 1),
  ];
  const r = buildRecords(hist, () => "weight_reps")[0];
  it("finds the heaviest, the best estimated 1RM, the best set and the best session", () => {
    expect(r.heaviest).toEqual({ value: 110, reps: 1, on: "2026-10-15" });
    expect(r.best1rm).toEqual({ value: 116.7, on: "2026-10-01" }); // 100 x 5 = 116.7 beats 105 x 3 = 115.5, 90 x 8 = 114 and 110 x 1
    expect(r.bestSetVolume).toEqual({ value: 720, on: "2026-10-08", kg: 90, reps: 8 }); // and says what the set was
    expect(r.bestSessionVolume).toEqual({ value: 1035, on: "2026-10-08" });
    expect(r.sessions).toBe(3);
  });
  it("lists the heaviest weight for each rep count actually done, warm-ups excluded", () => {
    expect(r.byReps).toEqual([{ reps: 1, kg: 110, on: "2026-10-15" }, { reps: 3, kg: 105, on: "2026-10-08" }, { reps: 5, kg: 100, on: "2026-10-01" }, { reps: 8, kg: 90, on: "2026-10-08" }]);
  });
  it("records time and distance for those kinds, and nothing invented for bodyweight", () => {
    const t = buildRecords([{ exerciseId: "run", sessionId: "a", performedOn: "2026-10-01", reps: null, weightKg: null, durationSeconds: 1800, distanceM: 5000, isWarmup: false }, { exerciseId: "run", sessionId: "b", performedOn: "2026-10-08", reps: null, weightKg: null, durationSeconds: 1700, distanceM: 5200, isWarmup: false }], () => "distance_duration")[0];
    expect(t.furthestMetres).toEqual({ value: 5200, on: "2026-10-08" });
    expect(t.longestSeconds).toEqual({ value: 1800, on: "2026-10-01" });
    expect(t.heaviest).toBeNull();
    expect(buildRecords([h("s1", "2026-10-01", null, 20)], () => "bodyweight_reps")[0].heaviest).toBeNull();
  });
  it("records most reps for bodyweight work, so a pull-up or a hanging leg raise has something to show", () => {
    const pull = buildRecords([h("s1", "2026-10-01", null, 6), h("s1", "2026-10-01", null, 8), h("s2", "2026-10-08", null, 9), h("s2", "2026-10-08", null, 12, { isWarmup: true })], () => "bodyweight_reps")[0];
    expect(pull.bestReps).toEqual({ value: 9, on: "2026-10-08" });
    expect(pull.heaviest).toBeNull();
    expect(pull.bestSetVolume).toBeNull();
    expect(pull.sessions).toBe(2);
  });

  it("records the heaviest added load and most reps for weighted bodyweight work", () => {
    const dip = buildRecords([h("s1", "2026-10-01", 10, 8), h("s2", "2026-10-08", 15, 6), h("s2", "2026-10-08", 15, 5)], () => "weighted_bodyweight")[0];
    expect(dip.heaviest).toEqual({ value: 15, reps: 6, on: "2026-10-08" });
    expect(dip.bestReps).toEqual({ value: 8, on: "2026-10-01" });
  });

  it("records the least help needed for assisted work, where lower is better and none is best", () => {
    const assisted = buildRecords([h("s1", "2026-10-01", 30, 8), h("s2", "2026-10-08", 25, 6), h("s2", "2026-10-08", 25, 5)], () => "assisted_bodyweight")[0];
    expect(assisted.leastAssist).toEqual({ value: 25, reps: 6, on: "2026-10-08" });
    const free = buildRecords([h("s1", "2026-10-01", 20, 8), h("s2", "2026-10-15", null, 1)], () => "assisted_bodyweight")[0];
    expect(free.leastAssist).toEqual({ value: 0, reps: 1, on: "2026-10-15" });
  });

  it("is empty for no history", () => {
    expect(buildRecords([], () => "weight_reps")).toEqual([]);
  });
});

describe("the best of one workout, in words", () => {
  const sets = (...x: [number | null, number | null][]) => x.map(([weightKg, reps]) => ({ weightKg, reps }));
  it("says what the best set was, not just a total", () => {
    expect(bestOfSession("weight_reps", sets([60, 8], [57.5, 8], [40, 10]))).toBe("Best set (volume) 480 kg: 60 kg × 8");
  });
  it("gives most reps for bodyweight, least help for assisted, and time or distance for those", () => {
    expect(bestOfSession("bodyweight_reps", sets([null, 6], [null, 9]))).toBe("Most reps 9");
    expect(bestOfSession("assisted_bodyweight", sets([30, 8], [25, 6]))).toBe("Least assistance 25 kg × 6");
    expect(bestOfSession("duration", [{ weightKg: null, reps: null, durationSeconds: 75 }])).toBe("Longest 1:15");
    expect(bestOfSession("distance_duration", [{ weightKg: null, reps: null, distanceM: 5200, durationSeconds: 1800 }])).toBe("Furthest 5.2 km");
  });
  it("is silent when nothing was done", () => {
    expect(bestOfSession("weight_reps", [])).toBeNull();
    expect(bestOfSession("weight_reps", sets([null, null]))).toBeNull();
  });
  it("never says 'lifted' for a volume figure", () => {
    expect(bestOfSession("weight_reps", sets([60, 8]))).not.toMatch(/lifted/);
  });
});

describe("a personal best, as it happens", () => {
  const prior = { max_weight: 100, est_1rm: 116.7, best_set_volume: 500 };
  const tick = (weightKg: number, reps: number) => ({ weightKg, reps, isWarmup: false });
  it("celebrates a heavier set, with what it beat", () => {
    const prs = livePrCheck({ type: "weight_reps", prior, earlier: [], set: tick(105, 3) });
    expect(prs.map((p) => p.type)).toContain("max_weight");
    expect(prs.find((p) => p.type === "max_weight")).toEqual({ type: "max_weight", value: 105, previous: 100 });
  });
  it("celebrates best set volume on its own", () => {
    // 90 x 8 is 720 kg lifted in one set (the old best was 500) without being heavier or a better estimated 1RM.
    const prs = livePrCheck({ type: "weight_reps", prior, earlier: [], set: tick(90, 8) });
    expect(prs.map((p) => p.type)).toEqual(["best_set_volume"]);
  });
  it("says nothing for an ordinary set, a warm-up, or a first-ever exercise (a baseline)", () => {
    expect(livePrCheck({ type: "weight_reps", prior, earlier: [], set: tick(80, 5) })).toEqual([]);
    expect(livePrCheck({ type: "weight_reps", prior, earlier: [], set: { ...tick(200, 5), isWarmup: true } })).toEqual([]);
    expect(livePrCheck({ type: "weight_reps", prior: {}, earlier: [], set: tick(60, 8) })).toEqual([]);
  });
  it("a second set at the same weight is not another record", () => {
    const first = tick(105, 3);
    expect(livePrCheck({ type: "weight_reps", prior, earlier: [first], set: tick(105, 3) })).toEqual([]);
    expect(livePrCheck({ type: "weight_reps", prior, earlier: [first], set: tick(107.5, 3) }).map((p) => p.type)).toContain("max_weight");
  });
  it("works for the other kinds: longer holds, less assistance", () => {
    expect(livePrCheck({ type: "duration", prior: { max_duration: 60 }, earlier: [], set: { weightKg: null, reps: null, durationSeconds: 75, isWarmup: false } }).map((p) => p.type)).toEqual(["max_duration"]);
    expect(livePrCheck({ type: "assisted_bodyweight", prior: { min_assist: 30, max_reps: 8 }, earlier: [], set: { weightKg: 25, reps: 5, isWarmup: false } }).map((p) => p.type)).toEqual(["min_assist"]);
  });
  it("words it briefly and kindly", () => {
    const m = livePrMessage(livePrCheck({ type: "weight_reps", prior, earlier: [], set: tick(110, 5) }));
    expect(m?.title).toBe("New personal bests!");
    expect(m?.detail).toContain("Heaviest lift: 110 kg");
    expect(livePrMessage(livePrCheck({ type: "weight_reps", prior, earlier: [], set: tick(105, 3) }))?.title).toBe("New personal best!");
    expect(livePrMessage([])).toBeNull();
    expect(livePrMessage([{ type: "max_reps", value: 12, previous: 10 }])).toEqual({ title: "New personal best!", detail: "Most reps: 12" });
    expect(`${m?.title} ${m?.detail}`).not.toMatch(/only|just|fail|miss|should/i);
  });
});
