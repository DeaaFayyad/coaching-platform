import { describe, expect, it } from "vitest";
import { pickLastSessions, summariseLast, type PastSession, type PastSet } from "./last-session";

const sess = (id: string, performed_on: string, completed = true): PastSession => ({ id, performed_on, completed_at: completed ? `${performed_on}T10:00:00Z` : null });
const set = (session_id: string, exercise_id: string, set_number: number, weight_kg: number | null, reps: number | null, is_warmup = false): PastSet => ({
  exercise_id, session_id, set_number, reps, weight_kg, is_warmup,
});

describe("pickLastSessions", () => {
  it("picks the most recent completed session per exercise", () => {
    const sessions = [sess("old", "2026-10-20"), sess("new", "2026-10-27")];
    const sets = [set("old", "squat", 1, 90, 8), set("new", "squat", 1, 95, 8), set("new", "squat", 2, 95, 7), set("old", "bench", 1, 70, 8)];
    const last = pickLastSessions(sets, sessions);
    expect(last.squat.performedOn).toBe("2026-10-27");
    expect(last.squat.sets.map((s) => [s.setNumber, s.weightKg, s.reps])).toEqual([[1, 95, 8], [2, 95, 7]]);
    expect(last.bench.performedOn).toBe("2026-10-20"); // bench wasn't in the newer session
  });

  it("ignores unfinished sessions", () => {
    const sessions = [sess("done", "2026-10-20"), sess("open", "2026-10-27", false)];
    const sets = [set("done", "squat", 1, 90, 8), set("open", "squat", 1, 200, 1)];
    expect(pickLastSessions(sets, sessions).squat.performedOn).toBe("2026-10-20");
  });

  it("returns nothing for exercises never done", () => {
    expect(pickLastSessions([], [sess("a", "2026-10-20")])).toEqual({});
  });

  it("breaks same-day ties by completion time", () => {
    const sessions: PastSession[] = [
      { id: "am", performed_on: "2026-10-27", completed_at: "2026-10-27T01:00:00Z" },
      { id: "pm", performed_on: "2026-10-27", completed_at: "2026-10-27T09:00:00Z" },
    ];
    const last = pickLastSessions([set("am", "x", 1, 10, 10), set("pm", "x", 1, 20, 10)], sessions);
    expect(last.x.sets[0].weightKg).toBe(20);
  });

  it("converts numeric strings from the database", () => {
    const last = pickLastSessions([{ ...set("a", "x", 1, null, 5), weight_kg: "62.50" as unknown as number }], [sess("a", "2026-10-20")]);
    expect(last.x.sets[0].weightKg).toBe(62.5);
  });
});

describe("summariseLast", () => {
  it("groups equal weights and skips warm-ups", () => {
    const text = summariseLast({
      performedOn: "2026-10-27",
      sets: [
        { setNumber: 1, reps: 10, weightKg: 40, isWarmup: true },
        { setNumber: 2, reps: 8, weightKg: 60, isWarmup: false },
        { setNumber: 3, reps: 8, weightKg: 60, isWarmup: false },
        { setNumber: 4, reps: 6, weightKg: 62.5, isWarmup: false },
      ],
    });
    expect(text).toBe("60 kg × 8, 8 · 62.5 kg × 6");
  });

  it("shows bare reps for bodyweight work and is empty when nothing usable", () => {
    expect(summariseLast({ performedOn: "x", sets: [{ setNumber: 1, reps: 10, weightKg: null, isWarmup: false }, { setNumber: 2, reps: 9, weightKg: 0, isWarmup: false }] })).toBe("10 · 9");
    expect(summariseLast({ performedOn: "x", sets: [{ setNumber: 1, reps: null, weightKg: 50, isWarmup: false }] })).toBe("");
  });
});
