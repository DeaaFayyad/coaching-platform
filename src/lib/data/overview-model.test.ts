import { describe, expect, it } from "vitest";
import { agoLabel, buildOverview, type OverviewRaw } from "./overview-model";

const TODAY = "2026-11-04"; // a Wednesday
const empty: OverviewRaw = { checkIn: null, programWeekdays: null, sessionDates: [], foodDates: [], weights: [], lastMessage: null, risk: null };

describe("buildOverview", () => {
  it("handles a brand-new client with nothing yet", () => {
    const o = buildOverview(empty, TODAY, "Australia/Sydney");
    expect(o).toEqual({ lastCheckIn: null, sessions: { done: 0, planned: null }, foodDays: { logged: 0, of: 7 }, weight: { current: null, change14: null, lastOn: null }, lastMessage: null, risk: null });
  });

  it("counts only this week's finished sessions (Monday to today) against the program's training days", () => {
    const o = buildOverview({ ...empty, programWeekdays: [0, 2, 4], sessionDates: ["2026-11-02", "2026-11-04", "2026-11-01", "2026-10-30", "2026-11-05"] }, TODAY, "Australia/Sydney");
    expect(o.sessions).toEqual({ done: 2, planned: 3 }); // 1 Nov (Sunday before), 30 Oct and tomorrow don't count
  });

  it("counts distinct days with food logged in the last 7 days, however many entries there were", () => {
    const o = buildOverview({ ...empty, foodDates: ["2026-11-04", "2026-11-04", "2026-11-04", "2026-11-03", "2026-10-29", "2026-10-28", "2026-11-05"] }, TODAY, "Australia/Sydney");
    expect(o.foodDays).toEqual({ logged: 3, of: 7 }); // 29 Oct is day 7; 28 Oct and tomorrow are outside
  });

  it("reads the last check-in's state and the local date it was sent", () => {
    const sent = buildOverview({ ...empty, checkIn: { due_on: "2026-11-02", state: "submitted", submitted_at: "2026-11-02T08:30:00Z" } }, TODAY, "Australia/Sydney");
    expect(sent.lastCheckIn).toEqual({ state: "submitted", dueOn: "2026-11-02", submittedOn: "2026-11-02" });
    // 23:30 UTC on the 2nd is already the 3rd in Sydney
    expect(buildOverview({ ...empty, checkIn: { due_on: "2026-11-02", state: "submitted", submitted_at: "2026-11-02T23:30:00Z" } }, TODAY, "Australia/Sydney").lastCheckIn?.submittedOn).toBe("2026-11-03");
    expect(buildOverview({ ...empty, checkIn: { due_on: "2026-10-26", state: "missed", submitted_at: null } }, TODAY, "Australia/Sydney").lastCheckIn).toEqual({ state: "missed", dueOn: "2026-10-26", submittedOn: null });
  });

  it("uses the smoothed weight and only claims a 2 week change once there are 2 weeks of history", () => {
    const days = Array.from({ length: 20 }, (_, i) => ({ measured_on: `2026-10-${String(15 + i > 31 ? 0 : 15 + i).padStart(2, "0")}`, weight_kg: 80 - i * 0.1 })).filter((d) => !d.measured_on.endsWith("-00"));
    const o = buildOverview({ ...empty, weights: days }, TODAY, "Australia/Sydney");
    expect(o.weight.current).not.toBeNull();
    expect(o.weight.lastOn).toBe(days[days.length - 1].measured_on);
    const few = buildOverview({ ...empty, weights: [{ measured_on: "2026-11-03", weight_kg: 71 }, { measured_on: "2026-11-04", weight_kg: "70.8" }] }, TODAY, "Australia/Sydney");
    expect(few.weight.change14).toBeNull();
    expect(few.weight.current).toBeCloseTo(70.9, 1);
  });

  it("says who wrote last, by local date", () => {
    expect(buildOverview({ ...empty, lastMessage: { sender_role: "client", created_at: "2026-11-02T01:00:00Z" } }, TODAY, "Australia/Sydney").lastMessage).toEqual({ fromClient: true, on: "2026-11-02" });
    expect(buildOverview({ ...empty, lastMessage: { sender_role: "coach", created_at: "2026-11-03T01:00:00Z" } }, TODAY, "Australia/Sydney").lastMessage?.fromClient).toBe(false);
  });

  it("describes how long ago in words", () => {
    expect(agoLabel("2026-11-04", TODAY)).toBe("today");
    expect(agoLabel("2026-11-03", TODAY)).toBe("yesterday");
    expect(agoLabel("2026-10-30", TODAY)).toBe("5 days ago");
  });
});
