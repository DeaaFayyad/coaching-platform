import { describe, expect, it } from "vitest";
import { groupToReview } from "./review-groups";

describe("check-ins to review, one row per client", () => {
  it("counts a client once, links the newest and keeps the most serious flag", () => {
    const g = groupToReview([
      { id: "a1", clientId: "liam", clientName: "Liam O'Connor", submittedAt: "2026-10-26T09:00:00Z", flags: ["injury"] },
      { id: "n1", clientId: "noah", clientName: "Noah", submittedAt: "2026-10-27T09:00:00Z", flags: [] },
      { id: "a2", clientId: "liam", clientName: "Liam O'Connor", submittedAt: "2026-11-02T09:00:00Z", flags: ["disordered_eating"] },
    ]);
    expect(g).toEqual([
      { clientId: "liam", clientName: "Liam O'Connor", count: 2, newestId: "a2", flag: "disordered_eating" },
      { clientId: "noah", clientName: "Noah", count: 1, newestId: "n1", flag: null },
    ]);
  });
  it("copes with nothing", () => expect(groupToReview([])).toEqual([]));
});
