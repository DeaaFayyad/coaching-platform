import { describe, expect, it } from "vitest";
import { cardLines, pickPhotoPair } from "./lines";
import type { RecapStats } from "./stats";
import { DEFAULT_SHARE, type ShareOptions } from "./view";

const stats: RecapStats = {
  dayNumber: 30,
  periodStart: "2026-08-03",
  periodEnd: "2026-09-01",
  sessions: 14,
  kgLifted: 42000,
  totalSessions: 14,
  totalKgLifted: 42000,
  weeksWithCoach: 5,
  checkIns: 4,
  lift: { name: "Back Squat, estimated 1 rep max", thenKg: 50, nowKg: 56.5, deltaKg: 6.5 },
  prs: [{ name: "Back Squat", on: "2026-08-20" }],
  milestones: ["Your 10th workout", "A new squat PR"],
  goodWeeks: 4,
  weeksInPeriod: 4,
  weight: { thenKg: 80, nowKg: 78.4, deltaKg: -1.6 },
  hasPhotos: true,
};
const keys = (o: ShareOptions) => cardLines(stats, o).map((l) => l.key);

describe("what goes on a recap card", () => {
  it("shows the training story by default and leaves out photos and body weight", () => {
    expect(keys(DEFAULT_SHARE)).toEqual(["sessions", "lifted", "strength", "consistency", "milestones"]);
    expect(JSON.stringify(cardLines(stats, DEFAULT_SHARE))).not.toMatch(/weight|78\.4|1\.6/i);
  });

  it("includes body weight only when the client turns it on, as the 7-day average", () => {
    const lines = cardLines(stats, { ...DEFAULT_SHARE, weight: true });
    expect(lines.at(-1)).toMatchObject({ key: "weight", value: "−1.6 kg", label: "7-day average weight" });
  });

  it("leaves out anything the client switched off, and anything with nothing to show", () => {
    expect(keys({ ...DEFAULT_SHARE, sessions: false, totalLifted: false, milestones: false })).toEqual(["strength", "consistency"]);
    const empty = { ...stats, lift: null, milestones: [], goodWeeks: 0 };
    expect(cardLines(empty, DEFAULT_SHARE).map((l) => l.key)).toEqual(["sessions", "lifted"]);
  });

  it("formats numbers the Australian way and never says anything negative", () => {
    const lines = cardLines(stats, { ...DEFAULT_SHARE, weight: true });
    expect(lines[1].value).toBe("42,000 kg");
    expect(lines.map((l) => `${l.value} ${l.label} ${l.note ?? ""}`).join(" ")).not.toMatch(/miss|fail|lost|behind|streak|only/i);
  });

  it("calls one session a workout, not workouts", () => {
    expect(cardLines({ ...stats, sessions: 1 }, DEFAULT_SHARE)[0].label).toBe("workout this month");
  });
});

describe("choosing a before and after", () => {
  const p = (takenOn: string, pose: string, url: string | null = "https://x/y.jpg") => ({ takenOn, pose, url });
  it("picks the oldest and newest of the same pose on different days, front first", () => {
    const pair = pickPhotoPair([p("2026-09-01", "side"), p("2026-08-03", "front"), p("2026-08-30", "front"), p("2026-08-03", "side")]);
    expect(pair?.then.takenOn).toBe("2026-08-03");
    expect(pair?.now.takenOn).toBe("2026-08-30");
    expect(pair?.then.pose).toBe("front");
  });

  it("needs two days, and a photo it can actually show", () => {
    expect(pickPhotoPair([p("2026-08-03", "front"), p("2026-08-03", "front")])).toBeNull();
    expect(pickPhotoPair([p("2026-08-03", "front"), p("2026-08-30", "front", null)])).toBeNull();
    expect(pickPhotoPair([])).toBeNull();
  });
});
