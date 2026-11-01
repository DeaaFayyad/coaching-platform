import { describe, expect, it } from "vitest";
import { weekStatus, type PlanInput, type SessionRef } from "./schedule";

// Program starts Monday 2 Nov 2026: two weeks, three days each, Mon/Wed/Fri.
const plan: PlanInput = {
  startDate: "2026-11-02",
  weekdays: [4, 0, 2], // deliberately unsorted: mapping uses sorted order (Mon, Wed, Fri)
  weeks: [
    { id: "w1", position: 0, days: [{ id: "a", name: "Upper", position: 0 }, { id: "b", name: "Lower", position: 1 }, { id: "c", name: "Full", position: 2 }] },
    { id: "w2", position: 1, days: [{ id: "d", name: "Upper 2", position: 0 }, { id: "e", name: "Lower 2", position: 1 }, { id: "f", name: "Full 2", position: 2 }] },
  ],
};

const done = (id: string, programDayId: string, performedOn: string): SessionRef => ({ id, programDayId, performedOn, completed: true });

describe("weekStatus", () => {
  it("before the start date nothing is due", () => {
    const s = weekStatus(plan, [], "2026-10-30");
    expect(s.phase).toBe("not_started");
    expect(s.days.every((d) => d.state === "upcoming")).toBe(true);
  });

  it("maps days to sorted weekdays and flags what's due today", () => {
    const s = weekStatus(plan, [], "2026-11-04"); // Wednesday of week 1
    expect(s.phase).toBe("active");
    expect(s.weekIndex).toBe(0);
    expect(s.days.map((d) => [d.name, d.scheduledOn, d.state])).toEqual([
      ["Upper", "2026-11-02", "missed"], // Monday passed without a session
      ["Lower", "2026-11-04", "due_today"],
      ["Full", "2026-11-06", "upcoming"],
    ]);
    expect(s.nextDayId).toBe("b");
  });

  it("marks completed days done and points at the next one", () => {
    const s = weekStatus(plan, [done("s1", "a", "2026-11-02")], "2026-11-03"); // Tuesday
    expect(s.days.map((d) => d.state)).toEqual(["done", "upcoming", "upcoming"]);
    expect(s.days[0].sessionId).toBe("s1");
    expect(s.doneCount).toBe(1);
    expect(s.nextDayId).toBe("b");
  });

  it("reports an unfinished session as in progress and resumes it", () => {
    const open: SessionRef = { id: "s9", programDayId: "b", performedOn: "2026-11-04", completed: false };
    const s = weekStatus(plan, [open], "2026-11-04");
    expect(s.days[1]).toMatchObject({ state: "in_progress", sessionId: "s9" });
    expect(s.nextDayId).toBe("b");
  });

  it("advances to week 2 after seven days and only counts that week's sessions", () => {
    const s = weekStatus(plan, [done("s1", "a", "2026-11-02")], "2026-11-09");
    expect(s.weekIndex).toBe(1);
    expect(s.weekStart).toBe("2026-11-09");
    expect(s.days.map((d) => d.dayId)).toEqual(["d", "e", "f"]);
    expect(s.days[0].state).toBe("due_today");
    expect(s.doneCount).toBe(0);
  });

  it("is flexible when no weekday schedule matches: first unfinished day is next, nothing is 'missed'", () => {
    const flexible: PlanInput = { ...plan, weekdays: [] };
    const s = weekStatus(flexible, [done("s1", "a", "2026-11-02")], "2026-11-06");
    expect(s.days.map((d) => d.state)).toEqual(["done", "upcoming", "upcoming"]);
    expect(s.days.every((d) => d.scheduledOn === null)).toBe(true);
    expect(s.nextDayId).toBe("b");
  });

  it("reports a finished program on its last week", () => {
    const s = weekStatus(plan, [], "2026-12-01");
    expect(s.phase).toBe("finished");
    expect(s.weekIndex).toBe(1);
  });

  it("returns no next day once everything in the week is done", () => {
    const sessions = [done("1", "a", "2026-11-02"), done("2", "b", "2026-11-04"), done("3", "c", "2026-11-06")];
    const s = weekStatus(plan, sessions, "2026-11-07");
    expect(s.doneCount).toBe(3);
    expect(s.nextDayId).toBeNull();
  });

  it("handles a program that starts mid-week (weeks are 7-day blocks from the start date)", () => {
    const wed: PlanInput = { ...plan, startDate: "2026-11-04", weekdays: [0, 2, 4] };
    const s = weekStatus(wed, [], "2026-11-09"); // Monday, still week 1 (Wed 4 - Tue 10)
    expect(s.weekIndex).toBe(0);
    expect(s.weekEnd).toBe("2026-11-10");
    expect(s.days.find((d) => d.name === "Upper")?.scheduledOn).toBe("2026-11-09"); // Monday falls late in the block
  });

  it("copes with a program with no weeks", () => {
    const s = weekStatus({ startDate: "2026-11-02", weekdays: [], weeks: [] }, [], "2026-11-03");
    expect(s.days).toEqual([]);
    expect(s.nextDayId).toBeNull();
  });
});
