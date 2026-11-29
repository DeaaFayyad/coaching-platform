import { describe, expect, it } from "vitest";
import { fakeDb } from "@/test/fake-db";
import { exerciseHistoryFor, lastSessionFor } from "./training";

const CLIENT = "c-1";
const BENCH = "bench";
const set = (session: string, n: number, weight: number, reps: number, created: string, exercise = BENCH, warmup = false) => ({ client_id: CLIENT, exercise_id: exercise, session_id: session, set_number: n, reps, weight_kg: weight, is_warmup: warmup, duration_seconds: null, distance_m: null, created_at: created });
const session = (id: string, on: string, programDay: string | null, done = true) => ({ id, client_id: CLIENT, performed_on: on, program_day_id: programDay, completed_at: done ? `${on}T10:00:00Z` : null });

describe("what you did last time", () => {
  const sessions = [
    session("planned-old", "2026-10-20", "day-1"),
    session("adhoc-new", "2026-11-02", null), // an empty workout they started themselves
    session("unfinished", "2026-11-03", "day-1", false),
    session("current", "2026-11-04", null, false),
  ];
  const sets = [
    set("planned-old", 1, 35, 8, "2026-10-20T09:00:00Z"),
    set("adhoc-new", 1, 37.5, 8, "2026-11-02T09:00:00Z"),
    set("adhoc-new", 2, 37.5, 7, "2026-11-02T09:01:00Z"),
    set("adhoc-new", 3, 37.5, 8, "2026-11-02T09:02:00Z"),
    set("adhoc-new", 4, 37.5, 7, "2026-11-02T09:03:00Z"),
    set("unfinished", 1, 40, 5, "2026-11-03T09:00:00Z"),
    set("current", 1, 40, 5, "2026-11-04T09:00:00Z"),
  ];

  it("finds the most recent finished session by exercise, planned or not, per set number", async () => {
    const { db } = fakeDb({ workout_sets: sets, workout_sessions: sessions });
    const last = await lastSessionFor(db, CLIENT, [BENCH], "current");
    expect(last[BENCH].performedOn).toBe("2026-11-02");
    expect(last[BENCH].sets.map((s) => [s.setNumber, s.weightKg, s.reps])).toEqual([[1, 37.5, 8], [2, 37.5, 7], [3, 37.5, 8], [4, 37.5, 7]]);
  });

  it("passes over a newer session with fewer sets than are planned now, and says so", async () => {
    const short = [...sets, set("planned-old", 2, 35, 8, "2026-10-20T09:01:00Z"), set("planned-old", 3, 35, 7, "2026-10-20T09:02:00Z"), set("planned-old", 4, 35, 6, "2026-10-20T09:03:00Z"), set("planned-old", 5, 35, 6, "2026-10-20T09:04:00Z")];
    const { db } = fakeDb({ workout_sets: short, workout_sessions: sessions });
    const five = await lastSessionFor(db, CLIENT, [BENCH], "current", { [BENCH]: 5 });
    expect(five[BENCH]).toMatchObject({ performedOn: "2026-10-20", passedOver: true });
    expect(five[BENCH].sets).toHaveLength(5);
    // Four are enough for the newer one.
    const four = await lastSessionFor(db, CLIENT, [BENCH], "current", { [BENCH]: 4 });
    expect(four[BENCH].performedOn).toBe("2026-11-02");
    expect(four[BENCH].passedOver).toBeUndefined();
  });

  it("takes the most recent session when none ever did that many sets, and warm-ups do not count", async () => {
    const withWarmup = [...sets, set("adhoc-new", 5, 20, 10, "2026-11-02T08:59:00Z", BENCH, true)];
    const { db } = fakeDb({ workout_sets: withWarmup, workout_sessions: sessions });
    const last = await lastSessionFor(db, CLIENT, [BENCH], "current", { [BENCH]: 5 });
    expect(last[BENCH].performedOn).toBe("2026-11-02");
    expect(last[BENCH].passedOver).toBeUndefined();
  });

  it("skips the session being logged and any session that was never finished", async () => {
    const { db } = fakeDb({ workout_sets: sets, workout_sessions: sessions });
    const last = await lastSessionFor(db, CLIENT, [BENCH], "adhoc-new");
    expect(last[BENCH].performedOn).toBe("2026-10-20");
  });

  it("gives nothing for an exercise they have never done", async () => {
    const { db } = fakeDb({ workout_sets: sets, workout_sessions: sessions });
    expect(await lastSessionFor(db, CLIENT, ["never"], "current")).toEqual({});
    expect(await lastSessionFor(db, CLIENT, [], "current")).toEqual({});
  });

  it("is not crowded out by another lift with a long history", async () => {
    // A thousand recent sets of something else, then one old bench session: bench must still be found.
    const crowd = Array.from({ length: 1000 }, (_, i) => set("adhoc-new", (i % 5) + 1, 20, 10, `2026-11-02T10:${String(i % 60).padStart(2, "0")}:00Z`, "squat"));
    const { db } = fakeDb({ workout_sets: [...crowd, set("planned-old", 1, 35, 8, "2026-10-20T09:00:00Z")], workout_sessions: sessions });
    const last = await lastSessionFor(db, CLIENT, [BENCH, "squat"], "current");
    expect(last[BENCH].performedOn).toBe("2026-10-20");
    expect(last.squat.performedOn).toBe("2026-11-02");
  });

  it("also brings the personal bests, so a lift added on the fly can celebrate a record", async () => {
    const ledger = [
      { client_id: CLIENT, exercise_id: BENCH, session_id: "adhoc-new", type: "max_weight", value: 37.5 },
      { client_id: CLIENT, exercise_id: BENCH, session_id: "current", type: "max_weight", value: 99 }, // this workout's own: never a prior best
    ];
    const { db } = fakeDb({ workout_sets: sets, workout_sessions: sessions, personal_records: ledger });
    const history = await exerciseHistoryFor(db, CLIENT, BENCH, "current");
    expect(history.priorBests).toEqual({ max_weight: 37.5 });
    expect(history.last?.sets).toHaveLength(4);
  });
});
