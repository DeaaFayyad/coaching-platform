import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/format/au";
import { activityState, comebacks, evaluateWeeks, neededFor, streakFrom, streakReachedOn, type WeekInput } from "./consistency";

// 2026-11-02 is a Monday. Week k starts START + 7k.
const START = "2026-09-07";
const wk = (k: number) => addDays(START, 7 * k);
const weeks = (done: number[], planned = 4): WeekInput[] => done.map((d, k) => ({ weekStart: wk(k), planned, done: d }));
const TODAY_AFTER = (n: number) => addDays(wk(n), 3); // a Thursday in week n (so weeks 0..n-1 are complete)

describe("a week is a hit at 75% of what was planned", () => {
  it("rounds down and needs at least one", () => {
    expect([1, 2, 3, 4, 5, 6, 0].map(neededFor)).toEqual([1, 1, 2, 3, 3, 4, 0]);
  });
  it("counts 3 of 4 as a hit", () => {
    const r = evaluateWeeks(weeks([3]), TODAY_AFTER(1));
    expect(r[0].state).toBe("hit");
  });
});

describe("grace: one short week in any rolling four is forgiven", () => {
  it("keeps the streak going through a single short week without adding to it", () => {
    const r = evaluateWeeks(weeks([4, 4, 1, 4, 4]), TODAY_AFTER(5));
    expect(r.map((x) => x.state)).toEqual(["hit", "hit", "forgiven", "hit", "hit"]);
    expect(streakFrom(r).weeks).toBe(4); // the forgiven week is neutral, not +1 and not a break
  });

  it("a second short week inside four weeks of the first does break it", () => {
    const r = evaluateWeeks(weeks([4, 1, 4, 1, 4]), TODAY_AFTER(5));
    expect(r.map((x) => x.state)).toEqual(["hit", "forgiven", "hit", "short", "hit"]);
    expect(streakFrom(r).weeks).toBe(1); // only the latest good week; the run restarts after the short week
  });

  it("the grace comes back once four weeks have passed", () => {
    const r = evaluateWeeks(weeks([1, 4, 4, 4, 1, 4]), TODAY_AFTER(6));
    expect(r.map((x) => x.state)).toEqual(["forgiven", "hit", "hit", "hit", "forgiven", "hit"]);
    expect(streakFrom(r).weeks).toBe(4);
  });

  it("reports whether a flex week is still available", () => {
    expect(streakFrom(evaluateWeeks(weeks([4, 4, 4]), TODAY_AFTER(3))).flexAvailable).toBe(true);
    expect(streakFrom(evaluateWeeks(weeks([4, 1, 4]), TODAY_AFTER(3))).flexAvailable).toBe(false);
    expect(streakFrom(evaluateWeeks(weeks([4, 1, 4, 4, 4, 4]), TODAY_AFTER(6))).flexAvailable).toBe(true);
  });
});

describe("repair: make-up sessions the next week cover a short week", () => {
  it("repairs a week when the extras in the following week make up the shortfall", () => {
    // week 1: 1 of 4 (needs 3). Week 2: 6 done vs 4 planned = 2 extra. 1 + 2 >= 3.
    const r = evaluateWeeks(weeks([4, 1, 6, 4]), TODAY_AFTER(4));
    expect(r[1].state).toBe("repaired");
    expect(r[1].makeup).toBe(2);
    expect(streakFrom(r).weeks).toBe(4);
  });

  it("does not repair when the extras fall short, and the grace can still apply", () => {
    const r = evaluateWeeks(weeks([4, 1, 5, 4]), TODAY_AFTER(4)); // 1 extra: 1 + 1 < 3
    expect(r[1].state).toBe("forgiven");
  });

  it("the week in progress can supply make-up sessions", () => {
    const r = evaluateWeeks(weeks([4, 1, 6]), TODAY_AFTER(2));
    expect(r[1].state).toBe("repaired");
  });

  it("ordinary sessions in the next week do not count as make-up", () => {
    const r = evaluateWeeks(weeks([4, 2, 4]), TODAY_AFTER(3));
    expect(r[1].makeup).toBe(0);
  });
});

describe("the week in progress and weeks with nothing planned", () => {
  it("never counts against the client", () => {
    const r = evaluateWeeks(weeks([4, 4, 0]), TODAY_AFTER(2));
    expect(r[2].state).toBe("current");
    expect(streakFrom(r).weeks).toBe(2);
  });
  it("adds once it is already a hit", () => {
    const r = evaluateWeeks(weeks([4, 4, 3]), TODAY_AFTER(2));
    expect(r[2].state).toBe("current_hit");
    expect(streakFrom(r).weeks).toBe(3);
  });
  it("treats a week with nothing planned as neutral", () => {
    const r = evaluateWeeks([{ weekStart: wk(0), planned: 4, done: 4 }, { weekStart: wk(1), planned: 0, done: 0 }, { weekStart: wk(2), planned: 4, done: 4 }], TODAY_AFTER(3));
    expect(r[1].state).toBe("rest");
    expect(streakFrom(r).weeks).toBe(2);
  });
  it("ignores weeks that haven't started", () => {
    expect(evaluateWeeks(weeks([4, 4, 4]), TODAY_AFTER(1))).toHaveLength(2);
  });
});

describe("never a broken streak", () => {
  it("a long lapse is a low number, and nothing in the result says 'broken', 'lost' or 'reset'", () => {
    const r = evaluateWeeks(weeks([4, 4, 4, 0, 0, 0]), TODAY_AFTER(6));
    const s = streakFrom(r);
    expect(s.weeks).toBe(0);
    expect(s.best).toBe(3); // the best run is kept as an achievement
    expect(Object.keys(s).join(" ")).not.toMatch(/broke|lost|reset|fail/i);
    expect(JSON.stringify(r)).not.toMatch(/broke|lost|reset|fail/i);
  });

  it("adding a session to any past week can never lower the streak", () => {
    const base = [4, 3, 1, 4, 2, 4, 0, 3];
    const before = streakFrom(evaluateWeeks(weeks(base), TODAY_AFTER(8))).weeks;
    for (let k = 0; k < base.length; k++) {
      const more = base.map((d, i) => (i === k ? d + 1 : d));
      expect(streakFrom(evaluateWeeks(weeks(more), TODAY_AFTER(8))).weeks, `an extra session in week ${k}`).toBeGreaterThanOrEqual(before);
    }
  });
});

describe("when each streak length was first reached", () => {
  it("gives the end of the week that reached it", () => {
    const r = evaluateWeeks(weeks([4, 4, 4, 4]), TODAY_AFTER(4));
    const reached = streakReachedOn(r);
    expect(reached.get(2)).toBe(addDays(wk(1), 6));
    expect(reached.get(4)).toBe(addDays(wk(3), 6));
    expect(reached.has(5)).toBe(false);
  });
});

describe("lapse and comeback", () => {
  it("names a lapse only to change the greeting", () => {
    expect(activityState([], "2026-11-02")).toBe("new");
    expect(activityState(["2026-10-30"], "2026-11-02")).toBe("active");
    expect(activityState(["2026-10-20"], "2026-11-02")).toBe("lapsed");
  });
  it("finds a return after a gap of two weeks or more, on the day they came back", () => {
    expect(comebacks(["2026-09-01", "2026-09-03", "2026-09-20", "2026-09-22"])).toEqual([{ on: "2026-09-20", gapDays: 17 }]);
    expect(comebacks(["2026-09-01", "2026-09-14"])).toEqual([]); // 13 days is an ordinary gap
    expect(comebacks(["2026-09-01"])).toEqual([]);
  });
});
