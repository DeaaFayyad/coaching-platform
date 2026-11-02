import { describe, expect, it } from "vitest";
import { addDays, weekStart } from "@/lib/format/au";
import { assembleHub, type HubRaw } from "./assemble";

const TODAY = "2026-11-04"; // Wednesday, day 93 for a client who started 2026-08-03
const START = "2026-08-03";
const EXERCISES = new Map([["sq", "Back Squat"], ["bp", "Bench Press"]]);

const base = (over: Partial<HubRaw> = {}): HubRaw => ({
  today: TODAY,
  startDate: START,
  program: { plannedPerWeek: 4, startDate: START },
  training: { sessions: [], lifts: [] },
  exerciseNames: EXERCISES,
  records: [],
  weights: [],
  bodySeries: [],
  photos: [],
  checkInDates: [],
  firstMealOn: null,
  foodWeeks: [],
  bestHabit: null,
  existingMilestoneKeys: new Set(),
  headline: ["strength", "consistency", "body"],
  range: "since_start",
  ...over,
});

/** `perWeek` sessions on Mon/Tue/Thu/Fri in each of `weeks` weeks starting `from`. */
const sessionsFor = (from: string, perWeek: number[], kg = 3000) =>
  perWeek.flatMap((n, w) => [0, 1, 3, 4].slice(0, n).map((d) => ({ date: addDays(from, w * 7 + d), kg, sets: 18 })));

const liftsFor = (sessions: { date: string }[], start: number, step: number) =>
  sessions.filter((_, i) => i % 2 === 0).map((s, i) => ({ exercise_id: "sq", date: s.date, e1rm: start + i * step, top: start * 0.85 }));

const NEGATIVE = /broke|broken|lost|reset|fail|missed|behind|plateau|stall|no progress|disappoint/i;

describe("a client making steady progress", () => {
  const sessions = sessionsFor(START, [...Array(13).fill(4), 2]); // thirteen full weeks, and Monday and Tuesday of this one
  const lifts = liftsFor(sessions, 50, 1.2);
  const raw = base({
    training: { sessions, lifts },
    records: [{ exerciseId: "sq", type: "max_weight", value: 70, achievedOn: "2026-11-02", isBaseline: false }, { exerciseId: "sq", type: "est_1rm", value: 82, achievedOn: "2026-11-02", isBaseline: false }],
    checkInDates: Array.from({ length: 12 }, (_, i) => addDays(START, 7 * (i + 1))),
    firstMealOn: addDays(START, 1),
    foodWeeks: [{ weekStart: "2026-11-02", daysLogged: 3, adherencePct: 88 }],
  });
  const h = assembleHub(raw);

  it("has a long run of good weeks, a full week so far, and totals that add up", () => {
    expect(h.streak.weeks).toBeGreaterThanOrEqual(12);
    expect(h.thisWeek).toEqual({ done: 2, planned: 4, needed: 3 }); // Mon and Tue so far this week
    expect(h.counters.totalSessions).toBe(sessions.length);
    expect(h.counters.totalKgLifted).toBe(sessions.length * 3000);
    expect(h.counters.weeksWithCoach).toBe(14);
    expect(h.journey.weekNumber).toBe(14);
  });

  it("leads the wins with the new PR and shows the lift going up, then to now", () => {
    expect(h.wins[0].kind).toBe("pr");
    expect(h.wins[0].title).toBe("New PR: Back Squat");
    expect(h.thenNow.lift?.delta).toBeGreaterThan(0);
    expect(h.thenNow.lift?.name).toBe("Back Squat");
  });

  it("finds milestones with dates, and tells the database only about the new ones", () => {
    expect(h.detected.map((m) => m.key)).toEqual(expect.arrayContaining(["early:first_workout", "sessions:50", "checkpoint:90", "streak:12", "checkins:10"]));
    const again = assembleHub({ ...raw, existingMilestoneKeys: new Set(h.detected.map((m) => m.key)) });
    expect(again.fresh).toEqual([]);
  });

  it("points at the next thing, nearest first", () => {
    expect(h.next.length).toBeGreaterThan(0);
    expect(h.next[0].progress).toBeGreaterThanOrEqual(h.next[h.next.length - 1].progress);
  });
});

describe("a client on a plateau", () => {
  // Training steadily, but the numbers have not moved for two months and there are no new PRs.
  const sessions = sessionsFor(START, Array(13).fill(3));
  const lifts = sessions.filter((_, i) => i % 2 === 0).map((s) => ({ exercise_id: "sq", date: s.date, e1rm: 60, top: 50 }));
  const h = assembleHub(base({ training: { sessions, lifts }, weights: Array.from({ length: 60 }, (_, i) => ({ date: addDays("2026-09-01", i), weightKg: 80 })), foodWeeks: [{ weekStart: "2026-11-02", daysLogged: 4, adherencePct: 90 }] }));

  it("still gets real wins, from consistency and effort, and says nothing discouraging", () => {
    expect(h.wins.length).toBeGreaterThanOrEqual(1);
    expect(h.wins.some((w) => w.kind === "week_hit" || w.kind === "other")).toBe(true);
    expect(h.wins.every((w) => w.kind !== "pr")).toBe(true);
    expect(JSON.stringify(h.wins)).not.toMatch(NEGATIVE);
  });

  it("shows a flat lift as exactly that: no change, not a loss", () => {
    expect(h.thenNow.lift).toMatchObject({ then: 60, now: 60, delta: 0 });
    expect(h.thenNow.weight?.delta).toBe(0);
  });
});

describe("a client who came back after a gap", () => {
  const before = sessionsFor(START, [4, 4, 4, 4, 4]); // five good weeks
  const back = [{ date: "2026-11-03", kg: 2500, sets: 15 }];
  const h = assembleHub(base({ training: { sessions: [...before, ...back], lifts: [] } }));

  it("welcomes them back, celebrates the return session, and counts only what they have done", () => {
    expect(h.activity).toBe("active");
    expect(h.comebackThisWeek).toBe(true);
    expect(h.wins[0]).toMatchObject({ kind: "milestone", title: "Welcome back" });
    expect(h.detected.some((m) => m.key === "comeback:2026-11-03")).toBe(true);
    expect(h.counters.totalSessions).toBe(before.length + 1);
  });

  it("does not show a streak count that looks like a scoreboard of failure", () => {
    expect(JSON.stringify(h)).not.toMatch(NEGATIVE);
  });
});

describe("a client in their first week", () => {
  const start = addDays(TODAY, -2);
  const h = assembleHub(base({ startDate: start, program: { plannedPerWeek: 3, startDate: start }, training: { sessions: [{ date: addDays(TODAY, -1), kg: 1800, sets: 12 }], lifts: [] }, firstMealOn: addDays(TODAY, -2), range: "since_start" }));

  it("gets quick wins and a short list of first steps", () => {
    expect(h.detected.map((m) => m.key)).toEqual(expect.arrayContaining(["early:first_workout", "early:first_meal"]));
    expect(h.next.map((n) => n.key)).toEqual(expect.arrayContaining(["early:first_checkin", "early:first_week"]));
    expect(h.wins[0]).toBeTruthy();
    expect(h.journey.weekNumber).toBe(1);
    expect(h.journey.next?.key).toBe("week1");
  });

  it("has nothing to compare yet, and says so by returning no comparison", () => {
    expect(h.thenNow.hasAnything).toBe(false);
  });
});

describe("a client who has gone quiet", () => {
  // Started in June, so no checkpoint or milestone falls in the last week; eight good weeks, then nothing for a long while.
  const QUIET_START = "2026-06-01";
  const sessions = sessionsFor(QUIET_START, [4, 4, 4, 4, 4, 4, 4, 4, ...Array(14).fill(0)]);
  const h = assembleHub(base({ startDate: QUIET_START, program: { plannedPerWeek: 4, startDate: QUIET_START }, training: { sessions, lifts: [] } }));

  it("is greeted as 'lapsed' (which only changes the tone), keeps every total, and still has a win", () => {
    expect(h.activity).toBe("lapsed");
    expect(h.streak.weeks).toBe(0);
    expect(h.streak.best).toBeGreaterThanOrEqual(8);
    expect(h.counters.totalSessions).toBe(sessions.length);
    expect(h.wins).toHaveLength(1);
    expect(h.wins[0].kind).toBe("other");
    expect(h.wins[0].title).toBe(`${sessions.length} workouts done with your coach`);
    expect(JSON.stringify(h)).not.toMatch(NEGATIVE);
  });
});

describe("a client with no program", () => {
  it("has no streak to speak of but still has totals, a heatmap and wins", () => {
    const sessions = sessionsFor("2026-10-12", [2, 2, 1]);
    const h = assembleHub(base({ program: null, training: { sessions, lifts: [] } }));
    expect(h.streak.weeks).toBe(0);
    expect(h.weeks.every((w) => w.state === "rest")).toBe(true);
    expect(h.heat).toHaveLength(12);
    expect(h.wins.length).toBeGreaterThanOrEqual(1);
  });
});

describe("ranges", () => {
  it("compares from the start of the chosen range", () => {
    const sessions = sessionsFor(START, Array(13).fill(4));
    const lifts = liftsFor(sessions, 50, 1.2);
    const all = assembleHub(base({ training: { sessions, lifts }, range: "since_start" }));
    const month = assembleHub(base({ training: { sessions, lifts }, range: "4w" }));
    expect(all.thenNow.from).toBe(START);
    expect(month.thenNow.from).toBe(addDays(TODAY, -28));
    expect(all.thenNow.lift!.delta).toBeGreaterThan(month.thenNow.lift!.delta);
    expect(weekStart(TODAY)).toBe("2026-11-02");
  });
});

describe("a fall in how often someone trains", () => {
  it("is not put in the then-and-now card (it is not a result), while the lift and totals still are", () => {
    const sessions = sessionsFor(START, [4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 0]); // eight good weeks, then six quiet ones
    const lifts = liftsFor(sessions, 50, 1.2);
    const h = assembleHub(base({ training: { sessions, lifts }, headline: ["consistency", "strength", "body"] }));
    expect(h.thenNow.rows.find((r) => r.key === "sessions")).toBeUndefined();
    expect(h.thenNow.lift).not.toBeNull();
    expect(h.counters.totalSessions).toBe(32);
  });
});

describe("a week still in progress", () => {
  it("never drags the then-and-now averages down: only finished weeks are compared", () => {
    const sessions = sessionsFor(START, [...Array(13).fill(4), 1]); // four a week, then one session so far this week
    const h = assembleHub(base({ training: { sessions, lifts: [] }, foodWeeks: [{ weekStart: "2026-10-26", daysLogged: 6, adherencePct: 90 }, { weekStart: "2026-11-02", daysLogged: 1, adherencePct: 90 }], headline: ["consistency", "nutrition", "strength"] }));
    const row = (key: string) => h.thenNow.rows.find((r) => r.key === key);
    expect(row("sessions")).toMatchObject({ then: 4, now: 4, delta: 0 });
    // Only one finished food week is in range, so there is nothing to compare yet rather than a made-up dip.
    expect(row("food")).toBeUndefined();
  });
});
