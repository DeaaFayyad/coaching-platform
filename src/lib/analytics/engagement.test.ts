import { describe, expect, it } from "vitest";
import { summariseEngagement, type EngagementEvent } from "./engagement";

const TODAY = "2026-11-04";
const tz = "Australia/Sydney";
// Noon in Sydney (AEDT, UTC+11) is 01:00 UTC.
const at = (date: string) => `${date}T01:00:00Z`;
const ev = (clientId: string, name: string, date: string, props: Record<string, unknown> = {}): EngagementEvent => ({ clientId, name, createdAt: at(date), props });

const clients = [
  { id: "a", name: "Active Ava", startDate: "2026-08-03" },
  { id: "q", name: "Quiet Quinn", startDate: "2026-08-03" },
  { id: "n", name: "New Nia", startDate: "2026-10-30" },
];

describe("engagement for a coach's clients", () => {
  const events: EngagementEvent[] = [
    ev("a", "app_opened", "2026-11-04"),
    ev("a", "hub_viewed", "2026-11-04"),
    ev("a", "hub_viewed", "2026-11-02"),
    ev("a", "quick_log_completed", "2026-11-03"),
    ev("a", "quick_log_completed", "2026-11-02"),
    ev("a", "journal_entry_created", "2026-10-20"),
    ev("a", "checkin_submitted", "2026-11-01", { specifics: true }),
    ev("a", "checkin_submitted", "2026-10-25", { specifics: false }),
    ev("a", "recap_shared", "2026-11-01"),
    ev("a", "help_now_used", "2026-11-03"),
    ev("a", "coach_congrats_sent", "2026-11-03"),
    ev("a", "recap_generated", "2026-10-04"),
    ev("a", "recap_released", "2026-10-05"),
    // Active around day 30 (2 Sep), day 60 (2 Oct) but not day 90 (1 Nov: only this older one)
    ev("a", "app_opened", "2026-09-01"),
    ev("a", "app_opened", "2026-10-01"),
    ev("q", "app_opened", "2026-08-05"),
    ev("n", "app_opened", "2026-11-03"),
  ];
  const e = summariseEngagement({ clients, events, today: TODAY, timeZone: tz });
  const ava = e.clients.find((c) => c.clientId === "a")!;

  it("counts what a client did in the windows that matter", () => {
    expect(ava.daysActive30).toBe(6); // 4 Nov, 2 Nov, 3 Nov, 1 Nov, 20 Oct, 25 Oct (the recap and congrats events are the coach's, not hers)
    expect(ava.hubViews30).toBe(2);
    expect(ava.quickLogs14).toBe(2);
    expect(ava.notes30).toBe(1);
    expect(ava.lastActive).toBe("2026-11-04");
  });

  it("does not count what the coach did about a client as the client being active", () => {
    const onlyCoach = summariseEngagement({ clients, events: [ev("q", "coach_congrats_sent", "2026-11-03"), ev("q", "recap_released", "2026-11-03")], today: TODAY, timeZone: tz });
    expect(onlyCoach.clients.find((c) => c.clientId === "q")!.daysActive30).toBe(0);
    expect(onlyCoach.totals.activeLast7).toBe(0);
  });

  it("works out retention at day 30, 60 and 90 as 'active in the two weeks up to that day', and null until reached", () => {
    expect(ava.retention).toEqual({ d30: true, d60: true, d90: true });
    const quiet = e.clients.find((c) => c.clientId === "q")!;
    expect(quiet.retention).toEqual({ d30: false, d60: false, d90: false });
    const nia = e.clients.find((c) => c.clientId === "n")!;
    expect(nia.retention).toEqual({ d30: null, d60: null, d90: null });
    expect(e.retention.d90).toEqual({ reached: 2, kept: 1 });
    expect(e.retention.d30).toEqual({ reached: 2, kept: 1 });
  });

  it("totals: who was active, who looked at their hub, logging, check-ins with specifics, help requests and recaps", () => {
    expect(e.totals).toMatchObject({ clients: 3, activeLast7: 2, hubViewersLast7: 1, checkIns30: 2, checkInsWithSpecifics30: 1, helpNow30: 1, congratsSent30: 1 });
    expect(e.totals.quickLogDaysPerClient14).toBe(0.7);
    expect(e.totals.recaps).toEqual({ generated: 1, released: 1, shared: 1 });
  });

  it("uses the client's dates, not UTC, so a late-evening event counts for the right day", () => {
    const late = summariseEngagement({ clients, events: [{ clientId: "q", name: "app_opened", createdAt: "2026-11-03T14:30:00Z", props: {} }], today: TODAY, timeZone: tz });
    expect(late.clients.find((c) => c.clientId === "q")!.lastActive).toBe("2026-11-04"); // 01:30 on the 4th in Sydney
  });

  it("has nothing to say about an empty roster, and no private-entry event can exist to be counted", () => {
    expect(summariseEngagement({ clients: [], events: [], today: TODAY, timeZone: tz }).totals).toMatchObject({ clients: 0, activeLast7: 0, quickLogDaysPerClient14: 0 });
  });
});

describe("check-ins with specifics", () => {
  const sent = (clientId: string, date: string, specifics: boolean) => ({ clientId, sentAt: `${date}T09:00:00Z`, specifics });
  it("counts the check-ins themselves, so ones sent before there were events are not '0 of 0'", () => {
    const e = summariseEngagement({ clients, events: [], today: TODAY, timeZone: tz, checkInsSent: [sent("a", "2026-10-28", true), sent("a", "2026-10-21", false), sent("q", "2026-10-30", true), sent("q", "2026-09-01", true)] });
    // The one from 1 September is outside the 30 days.
    expect(e.totals.checkIns30).toBe(3);
    expect(e.totals.checkInsWithSpecifics30).toBe(2);
  });
  it("falls back to the events when the check-ins are not supplied", () => {
    const e = summariseEngagement({ clients, events: [ev("a", "checkin_submitted", "2026-10-25", { specifics: true }), ev("a", "checkin_submitted", "2026-10-26", { specifics: false })], today: TODAY, timeZone: tz });
    expect(e.totals).toMatchObject({ checkIns30: 2, checkInsWithSpecifics30: 1 });
  });
});

