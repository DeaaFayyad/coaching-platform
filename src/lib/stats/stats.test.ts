import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/format/au";
import { evaluateWeeks, streakFrom, type WeekInput } from "./consistency";
import { counters, kgLiftedBySets } from "./counters";
import { heatmap } from "./heatmap";
import { detectMilestones, newMilestones, ordinal, type MilestoneInput } from "./milestones";
import { nextLiftTarget, nextMilestones } from "./next-milestone";
import { buildThenNow, rangeStart, rowFromSeries } from "./snapshot";
import { keyLift, liftChange, liftSeries, prTimeline } from "./strength";
import { journey, recapDays } from "./timeline";
import { volumeUp, weeklyVolume } from "./volume";
import { pickWins, type WinInput } from "./wins";

const START = "2026-08-03"; // a Monday
const TODAY = "2026-11-04"; // a Wednesday, day 93

describe("never-reset counters", () => {
  const base = { completedSessions: 12, sets: [{ weightKg: 60, reps: 5, isWarmup: false }], checkInsSubmitted: 3, startDate: START, today: TODAY };

  it("adds up working sets only, and ignores warm-ups and sets without a weight or reps", () => {
    expect(kgLiftedBySets([{ weightKg: 60, reps: 5, isWarmup: false }, { weightKg: 20, reps: 10, isWarmup: true }, { weightKg: null, reps: 8, isWarmup: false }, { weightKg: 50, reps: null, isWarmup: false }])).toBe(300);
  });

  it("counts weeks with the coach from week one", () => {
    expect(counters({ ...base, today: START }).weeksWithCoach).toBe(1);
    expect(counters({ ...base, today: addDays(START, 6) }).weeksWithCoach).toBe(1);
    expect(counters({ ...base, today: addDays(START, 7) }).weeksWithCoach).toBe(2);
  });

  it("only ever goes up as history grows, whatever else changes", () => {
    const a = counters(base);
    const b = counters({ ...base, completedSessions: 13, sets: [...base.sets, { weightKg: 40, reps: 8, isWarmup: false }], checkInsSubmitted: 4, today: addDays(TODAY, 7) });
    expect(b.totalSessions).toBeGreaterThanOrEqual(a.totalSessions);
    expect(b.totalKgLifted).toBeGreaterThanOrEqual(a.totalKgLifted);
    expect(b.totalCheckIns).toBeGreaterThanOrEqual(a.totalCheckIns);
    expect(b.weeksWithCoach).toBeGreaterThanOrEqual(a.weeksWithCoach);
  });
});

describe("milestones", () => {
  const weeks: WeekInput[] = Array.from({ length: 13 }, (_, k) => ({ weekStart: addDays(START, 7 * k), planned: 3, done: 3 }));
  const sessions = Array.from({ length: 30 }, (_, i) => ({ performedOn: addDays(START, 2 + Math.floor(i * 3)), kgLifted: 400 }));
  const input = (over: Partial<MilestoneInput> = {}): MilestoneInput => ({
    today: TODAY,
    startDate: START,
    sessions,
    checkInDates: [addDays(START, 7), addDays(START, 14), addDays(START, 21), addDays(START, 28), addDays(START, 35)],
    firstMealOn: addDays(START, 1),
    prs: [{ id: "p1", exerciseName: "Back Squat", achievedOn: addDays(START, 20) }],
    weeks: evaluateWeeks(weeks, TODAY),
    ...over,
  });

  it("finds what has been reached, with the date it was reached", () => {
    const m = new Map(detectMilestones(input()).map((x) => [x.key, x]));
    expect(m.get("early:first_workout")?.achievedOn).toBe(sessions[0].performedOn);
    expect(m.get("sessions:10")?.achievedOn).toBe(sessions[9].performedOn);
    expect(m.get("sessions:25")?.achievedOn).toBe(sessions[24].performedOn);
    expect(m.has("sessions:50")).toBe(false);
    expect(m.get("kg:5000")?.achievedOn).toBe(sessions[12].performedOn); // 13 x 400 = 5,200
    expect(m.get("checkins:5")?.title).toBe("5th check-in");
    expect(m.get("checkpoint:90")?.achievedOn).toBe(addDays(START, 90));
    expect(m.get("pr:p1")?.title).toBe("New PR: Back Squat");
    expect(m.get("early:first_pr")).toBeTruthy();
    expect(m.get("early:first_week")?.achievedOn).toBe(addDays(START, 7));
  });

  it("never awards the same milestone twice: running it again, even with more history, gives nothing already held", () => {
    const first = detectMilestones(input());
    const held = new Set(first.map((m) => m.key));
    expect(newMilestones(first, held)).toEqual([]);
    // More history: only genuinely new keys come back.
    const more = detectMilestones(input({ sessions: [...sessions, { performedOn: TODAY, kgLifted: 400 }, ...Array.from({ length: 25 }, (_, i) => ({ performedOn: addDays(TODAY, -i - 1), kgLifted: 100 }))] }));
    const fresh = newMilestones(more, held);
    expect(fresh.every((m) => !held.has(m.key))).toBe(true);
    expect(fresh.map((m) => m.key)).toContain("sessions:50");
    expect(new Set(more.map((m) => m.key)).size).toBe(more.length); // keys are unique within one run too
  });

  it("celebrates a return after a gap, only if it was recent", () => {
    const gap = [{ performedOn: addDays(TODAY, -40), kgLifted: 100 }, { performedOn: addDays(TODAY, -39), kgLifted: 100 }, { performedOn: addDays(TODAY, -2), kgLifted: 100 }];
    const m = detectMilestones(input({ sessions: gap }));
    expect(m.find((x) => x.key === `comeback:${addDays(TODAY, -2)}`)?.title).toBe("Welcome back");
    const old = [{ performedOn: addDays(TODAY, -90), kgLifted: 100 }, { performedOn: addDays(TODAY, -60), kgLifted: 100 }, { performedOn: addDays(TODAY, -59), kgLifted: 100 }];
    expect(detectMilestones(input({ sessions: old })).some((x) => x.kind === "comeback")).toBe(false);
  });

  it("has nothing about the first week before a week has passed, and nothing for a client with no history", () => {
    expect(detectMilestones(input({ sessions: [], checkInDates: [], firstMealOn: null, prs: [], weeks: [], today: addDays(START, 3) }))).toEqual([]);
  });

  it("is worded as achievements: no milestone mentions missing, losing or breaking anything", () => {
    for (const m of detectMilestones(input())) expect(`${m.title} ${m.detail}`).not.toMatch(/miss|lost|lose|broke|fail|behind|only/i);
  });

  it("writes ordinals correctly", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 50, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "50th", "101st", "111th"]);
  });
});

describe("wins this week", () => {
  const quiet: WinInput = { newPrs: [], newMilestones: [], week: null, streakWeeks: 0, volume: { up: false, pct: 0 }, bestHabit: null, sessionsThisWeek: 0, foodDaysLogged: 0, checkInSentThisWeek: false, comebackThisWeek: false, totalSessions: 0, weeksWithCoach: 1 };

  it("ranks a new PR above a milestone above a good week above more volume above a habit, and shows three at most", () => {
    const week = evaluateWeeks([{ weekStart: "2026-11-02", planned: 4, done: 3 }], TODAY)[0];
    const wins = pickWins({ ...quiet, newPrs: [{ exerciseId: "sq", exerciseName: "Squat", summary: "Heaviest 60 kg" }], newMilestones: [{ key: "sessions:25", title: "Your 25th workout", detail: "" }], week, volume: { up: true, pct: 12 }, bestHabit: { name: "Steps", daysMet: 6 }, sessionsThisWeek: 3 });
    expect(wins).toHaveLength(3);
    expect(wins.map((w) => w.kind)).toEqual(["pr", "milestone", "week_hit"]);
  });

  it("gives a plateauing client a real, positive win from the other categories", () => {
    // No PR, no milestone, weight flat, volume flat: but they trained and logged food.
    const wins = pickWins({ ...quiet, sessionsThisWeek: 3, foodDaysLogged: 6, totalSessions: 40, weeksWithCoach: 14 });
    expect(wins.length).toBeGreaterThanOrEqual(1);
    expect(wins.some((w) => w.kind === "other")).toBe(true);
    expect(wins[0].title).toBe("You trained 3 times this week");
    for (const w of wins) expect(`${w.title} ${w.detail}`).not.toMatch(/plateau|stall|no progress|nothing|didn't|failed/i);
  });

  it("is never empty, even after a week of doing nothing: it falls back to a total that only goes up", () => {
    expect(pickWins({ ...quiet, totalSessions: 40, weeksWithCoach: 14 })[0].title).toBe("40 workouts done with your coach");
    expect(pickWins(quiet)[0].title).toBe("Week 1 and you're here");
  });

  it("names a comeback first", () => {
    expect(pickWins({ ...quiet, comebackThisWeek: true, sessionsThisWeek: 1 })[0].title).toBe("Welcome back");
  });
});

describe("then vs now", () => {
  const lift = { name: "Back Squat", points: [{ date: "2026-08-10", est1rm: 50, topWeightKg: 45 }, { date: "2026-09-10", est1rm: 56, topWeightKg: 50 }, { date: "2026-10-10", est1rm: 60, topWeightKg: 55 }, { date: "2026-10-31", est1rm: 58, topWeightKg: 52 }] };

  it("compares the first reading with the best of the latest three, so one off day isn't a step back", () => {
    const t = buildThenNow({ from: START, to: TODAY, keyLift: lift, weights: [], rows: [], photos: [] });
    expect(t.lift).toEqual({ name: "Back Squat", unit: "kg", then: 50, now: 60, delta: 10 });
  });

  it("uses the smoothed weight, and says nothing about a weight with too little history", () => {
    const weights = Array.from({ length: 20 }, (_, i) => ({ date: addDays("2026-09-01", i), weightKg: 80 - i * 0.1 }));
    const t = buildThenNow({ from: "2026-09-01", to: "2026-09-20", keyLift: null, weights, rows: [], photos: [] });
    expect(t.weight?.delta).toBeLessThan(0);
    expect(buildThenNow({ from: START, to: TODAY, keyLift: null, weights: [{ date: "2026-10-01", weightKg: 80 }], rows: [], photos: [] }).weight).toBeNull();
  });

  it("pairs photos of the same pose from different days, preferring front", () => {
    const photos = [
      { id: "a", takenOn: "2026-08-04", pose: "side" },
      { id: "b", takenOn: "2026-10-30", pose: "side" },
      { id: "c", takenOn: "2026-08-05", pose: "front" },
      { id: "d", takenOn: "2026-11-01", pose: "front" },
    ];
    const t = buildThenNow({ from: START, to: TODAY, keyLift: null, weights: [], rows: [], photos });
    expect(t.photos).toMatchObject({ pose: "front", then: { id: "c" }, now: { id: "d" } });
    expect(buildThenNow({ from: START, to: TODAY, keyLift: null, weights: [], rows: [], photos: [photos[0], photos[2]] }).photos).toBeNull(); // different poses: no pair
  });

  it("only looks inside the chosen range", () => {
    const t = buildThenNow({ from: "2026-10-01", to: TODAY, keyLift: lift, weights: [], rows: [], photos: [] });
    expect(t.lift?.then).toBe(60);
  });

  it("builds a row from a series with first-vs-latest readings, and shows at most two", () => {
    const row = rowFromSeries("waist", "Waist", "cm", [{ date: "2026-08-04", value: 90 }, { date: "2026-10-30", value: 86 }], START, TODAY);
    expect(row).toEqual({ key: "waist", label: "Waist", unit: "cm", then: 90, now: 86, delta: -4 });
    expect(rowFromSeries("x", "X", "u", [{ date: "2026-10-30", value: 1 }], START, TODAY)).toBeNull();
    expect(buildThenNow({ from: START, to: TODAY, keyLift: null, weights: [], rows: [row, row, row], photos: [] }).rows).toHaveLength(2);
  });

  it("knows its ranges, and never reaches back before the client started", () => {
    expect(rangeStart("since_start", TODAY, START)).toBe(START);
    expect(rangeStart("4w", TODAY, START)).toBe(addDays(TODAY, -28));
    expect(rangeStart("12w", TODAY, "2026-10-20")).toBe("2026-10-20");
    expect(rangeStart("custom", TODAY, START, "2026-09-15")).toBe("2026-09-15");
    expect(rangeStart("custom", TODAY, START, "2026-01-01")).toBe(START);
  });

  it("reports when there is nothing to compare yet", () => {
    expect(buildThenNow({ from: START, to: TODAY, keyLift: null, weights: [], rows: [], photos: [] }).hasAnything).toBe(false);
  });
});

describe("strength", () => {
  const sets = [
    { exerciseId: "sq", date: "2026-09-01", weightKg: 50, reps: 5, isWarmup: false },
    { exerciseId: "sq", date: "2026-09-01", weightKg: 30, reps: 10, isWarmup: true },
    { exerciseId: "sq", date: "2026-09-08", weightKg: 55, reps: 5, isWarmup: false },
    { exerciseId: "sq", date: "2026-09-15", weightKg: 60, reps: 5, isWarmup: false },
    { exerciseId: "bp", date: "2026-09-01", weightKg: 40, reps: 8, isWarmup: false },
    { exerciseId: "dl", date: "2026-09-01", weightKg: null, reps: 8, isWarmup: false },
  ];

  it("keeps the best estimated 1RM per training day and skips warm-ups and sets without a load", () => {
    const s = liftSeries(sets);
    expect(s.get("sq")).toHaveLength(3);
    expect(s.get("sq")?.[0].est1rm).toBeCloseTo(58.3, 1);
    expect(s.has("dl")).toBe(false);
  });

  it("features the lift done on the most days, and not a lift with a single data point", () => {
    expect(keyLift(liftSeries(sets))?.exerciseId).toBe("sq");
    expect(keyLift(new Map([["bp", liftSeries(sets).get("bp") ?? []]]))).toBeNull();
  });

  it("measures change from the first reading to the best of the last three", () => {
    expect(liftChange(liftSeries(sets).get("sq") ?? [])).toMatchObject({ then: 58.3, now: 70 });
    expect(liftChange([])).toBeNull();
  });

  it("builds a PR timeline: newest first, one row per exercise per day, baselines left out, recent ones marked new", () => {
    const rows = prTimeline(
      [
        { exerciseId: "sq", type: "max_weight", value: 60, achievedOn: "2026-10-30", isBaseline: false },
        { exerciseId: "sq", type: "est_1rm", value: 70, achievedOn: "2026-10-30", isBaseline: false },
        { exerciseId: "sq", type: "max_weight", value: 50, achievedOn: "2026-09-01", isBaseline: true },
        { exerciseId: "bp", type: "max_weight", value: 40, achievedOn: "2026-09-20", isBaseline: false },
      ],
      new Map([["sq", "Back Squat"], ["bp", "Bench Press"]]),
      TODAY,
    );
    expect(rows.map((r) => r.exerciseName)).toEqual(["Back Squat", "Bench Press"]);
    expect(rows[0]).toMatchObject({ summary: "Heaviest 60 kg · Est. 1RM 70 kg", isNew: true });
    expect(rows[1].isNew).toBe(false);
  });
});

describe("volume", () => {
  it("is up when this week beats the recent average by 5% or more, and never a target", () => {
    const sets = [
      ...[1, 2, 3, 4].map((k) => ({ date: addDays("2026-11-02", -7 * k), weightKg: 100, reps: 10, isWarmup: false })),
      { date: "2026-11-03", weightKg: 100, reps: 12, isWarmup: false },
    ];
    expect(volumeUp(weeklyVolume(sets), "2026-11-02")).toEqual({ up: true, pct: 20 });
    expect(volumeUp(weeklyVolume(sets.slice(0, 4)), "2026-11-02")).toEqual({ up: false, pct: 0 });
  });
});

describe("first steps are real events from the first month", () => {
  const base = { today: addDays(START, 99), startDate: START, checkInDates: [] as string[], prs: [] as { id: string; exerciseName: string; achievedOn: string }[], weeks: [] as never[] };
  it("a first session recorded at day 60 is when they started using the app, not a first workout", () => {
    const late = detectMilestones({ ...base, sessions: [{ performedOn: addDays(START, 60), kgLifted: 5000 }], firstMealOn: addDays(START, 61) });
    expect(late.map((m) => m.key).filter((k) => k.startsWith("early:"))).toEqual([]);
  });
  it("the same events in the first month are celebrated", () => {
    const early = detectMilestones({ ...base, sessions: [{ performedOn: addDays(START, 3), kgLifted: 5000 }], firstMealOn: addDays(START, 1), checkInDates: [addDays(START, 9)] });
    expect(early.map((m) => m.key)).toEqual(expect.arrayContaining(["early:first_workout", "early:first_meal", "early:first_checkin"]));
  });
});

describe("next milestone", () => {
  it("starts with the first-week quick wins, then the nearest round number", () => {
    const n = nextMilestones({ daysIn: 5, reachedKeys: new Set(["early:first_workout"]), totalSessions: 1, totalKgLifted: 300, totalCheckIns: 0, keyLift: null });
    expect(n.slice(0, 2).map((x) => x.key)).toEqual(["early:first_checkin", "early:first_meal"]);
    const later = nextMilestones({ daysIn: 5, reachedKeys: new Set(["early:first_workout", "early:first_checkin", "early:first_meal", "early:first_week", "early:first_pr"]), totalSessions: 48, totalKgLifted: 21000, totalCheckIns: 9, keyLift: { name: "Back Squat", est1rm: 96 } });
    expect(later[0]).toMatchObject({ key: "sessions:50", remaining: 2, unit: "workouts" });
    expect(later).toHaveLength(3);
    expect(later.map((x) => x.progress)).toEqual([...later.map((x) => x.progress)].sort((a, b) => b - a)); // nearest first
    // With the round-number totals used up, the lift target is what's left.
    const onlyLift = nextMilestones({ daysIn: 5, reachedKeys: new Set(["early:first_workout", "early:first_checkin", "early:first_meal", "early:first_week", "early:first_pr"]), totalSessions: 1000, totalKgLifted: 1_000_000, totalCheckIns: 50, keyLift: { name: "Back Squat", est1rm: 96 } });
    expect(onlyLift).toEqual([{ key: "lift:100", title: "100 kg Back Squat", remaining: 4, unit: "kg to go", progress: 0.6 }]);
  });
  it("offers first steps in the first month only, and 'finish your first week' only during that week", () => {
    const base = { reachedKeys: new Set<string>(), totalSessions: 60, totalKgLifted: 40000, totalCheckIns: 12, keyLift: null };
    const threeDone = new Set(["early:first_workout", "early:first_checkin", "early:first_meal"]);
    expect(nextMilestones({ ...base, reachedKeys: threeDone, daysIn: 3 }).map((n) => n.key)).toContain("early:first_week");
    expect(nextMilestones({ ...base, reachedKeys: threeDone, daysIn: 10 }).map((n) => n.key)).not.toContain("early:first_week");
    // Day 10: the first week is over, so it can't be "finished"; the other first steps are still on offer.
    const day10 = nextMilestones({ ...base, daysIn: 10 }).map((n) => n.key);
    expect(day10).not.toContain("early:first_week");
    expect(day10).toContain("early:first_workout");
    // Day 99 with nothing recorded as a "first": no first steps at all, only the next round number.
    const day99 = nextMilestones({ ...base, daysIn: 99 });
    expect(day99.some((n) => n.key.startsWith("early:"))).toBe(false);
    expect(day99.length).toBeGreaterThan(0);
  });
  it("picks a lift target by size", () => {
    expect(nextLiftTarget(42)).toEqual({ prev: 40, next: 45 });
    expect(nextLiftTarget(96)).toEqual({ prev: 90, next: 100 });
    expect(nextLiftTarget(205)).toEqual({ prev: 200, next: 225 });
  });
});

describe("journey and heatmap", () => {
  it("numbers the weeks from one and reports the checkpoints reached", () => {
    const j = journey(START, TODAY);
    expect(j.weekNumber).toBe(14);
    expect(j.checkpoints.filter((c) => c.reached).map((c) => c.key)).toEqual(["day1", "week1", "day30", "day60", "day90"]);
    expect(j.next).toBeNull();
    expect(journey(START, START).weekNumber).toBe(1);
    expect(journey(START, addDays(START, 10)).next?.key).toBe("day30");
    expect(journey(START, addDays(START, 10)).inFirst90).toBe(true);
  });
  it("lists the recaps due at 30, 60, 90 and every 30 days after", () => {
    expect(recapDays(START, addDays(START, 95))).toEqual([30, 60, 90]);
    expect(recapDays(START, addDays(START, 125))).toEqual([30, 60, 90, 120]);
    expect(recapDays(START, addDays(START, 10))).toEqual([]);
  });
  it("lays out weeks as columns of seven days, Monday first, ending with this week", () => {
    const cells = heatmap(["2026-11-02", "2026-11-02", "2026-10-30"], TODAY, 12);
    expect(cells).toHaveLength(12);
    expect(cells.every((c) => c.length === 7)).toBe(true);
    const last = cells[11];
    expect(last[0]).toMatchObject({ date: "2026-11-02", count: 2, level: 2, future: false });
    expect(last[3]).toMatchObject({ date: "2026-11-05", future: true });
    expect(cells[10][4]).toMatchObject({ date: "2026-10-30", level: 1 });
  });
});

describe("the layer as a whole", () => {
  it("gives a client who trained 3 of 4 planned sessions a hit week and a positive win, with no negative word anywhere", () => {
    const weeks = evaluateWeeks([{ weekStart: "2026-10-26", planned: 4, done: 3 }, { weekStart: "2026-11-02", planned: 4, done: 3 }], TODAY);
    const streak = streakFrom(weeks);
    expect(streak.weeks).toBe(2);
    const wins = pickWins({ newPrs: [], newMilestones: [], week: weeks[1], streakWeeks: streak.weeks, volume: { up: false, pct: 0 }, bestHabit: null, sessionsThisWeek: 3, foodDaysLogged: 2, checkInSentThisWeek: false, comebackThisWeek: false, totalSessions: 20, weeksWithCoach: 14 });
    expect(wins[0]).toMatchObject({ kind: "week_hit", detail: "3 of 4 planned sessions, 2 good weeks in a row." });
  });
});
