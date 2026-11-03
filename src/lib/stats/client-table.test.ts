import { describe, expect, it } from "vitest";
import { buildClientTable, lastActiveLabel } from "./client-table";

const localDay = (instant: string) => instant.slice(0, 10);
const base = { clients: [{ id: "a" }, { id: "b" }, { id: "c" }], weights: [], doneThisWeek: new Map(), plannedPerWeek: new Map(), lastActiveAt: new Map(), risks: new Map(), today: "2026-11-03", timeZone: "Australia/Sydney" };

describe("the client table", () => {
  it("draws the last 14 weigh-ins oldest first and the change across them", () => {
    const weights = Array.from({ length: 20 }, (_, i) => ({ clientId: "a", on: `2026-10-${String(i + 1).padStart(2, "0")}`, kg: 80 - i * 0.1 }));
    const [a] = buildClientTable({ ...base, weights: weights.reverse() }, localDay);
    expect(a.spark).toHaveLength(14);
    expect(a.spark[0]).toBeGreaterThan(a.spark[13]);
    expect(a.deltaKg).toBe(-1.3);
  });

  it("has no change with fewer than two weigh-ins, and an empty line with none", () => {
    const rows = buildClientTable({ ...base, weights: [{ clientId: "a", on: "2026-11-01", kg: 80 }] }, localDay);
    expect(rows[0]).toMatchObject({ spark: [80], deltaKg: null });
    expect(rows[1]).toMatchObject({ spark: [], deltaKg: null });
  });

  it("reads this week's training against the plan, and never past 100", () => {
    const rows = buildClientTable({ ...base, doneThisWeek: new Map([["a", 2], ["b", 5]]), plannedPerWeek: new Map([["a", 4], ["b", 3]]) }, localDay);
    expect(rows[0]).toMatchObject({ done: 2, planned: 4, adherencePct: 50 });
    expect(rows[1]).toMatchObject({ done: 5, planned: 3, adherencePct: 100 });
    expect(rows[2]).toMatchObject({ done: 0, planned: null, adherencePct: null });
  });

  it("counts whole days since they last opened the app, in their own calendar", () => {
    const rows = buildClientTable({ ...base, lastActiveAt: new Map([["a", "2026-11-03T05:00:00Z"], ["b", "2026-10-27T05:00:00Z"]]) }, localDay);
    expect(rows.map((r) => r.lastActiveDays)).toEqual([0, 7, null]);
  });

  it("carries the risk level through", () => {
    const rows = buildClientTable({ ...base, risks: new Map([["b", { level: "high" as const, score: 70 }]]) }, localDay);
    expect(rows.map((r) => r.risk?.level ?? null)).toEqual([null, "high", null]);
  });
});

describe("last active in words", () => {
  it("is plain and never a reproach", () => {
    expect([null, 0, 1, 3, 13, 14, 30].map(lastActiveLabel)).toEqual(["Not yet", "Today", "Yesterday", "3 days ago", "13 days ago", "2 weeks ago", "4 weeks ago"]);
    for (const d of [null, 0, 1, 3, 30]) expect(lastActiveLabel(d)).not.toMatch(/overdue|missed|inactive|lapsed|behind/i);
  });
});
