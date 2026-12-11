import { describe, expect, it } from "vitest";
import { keptUntil, removalDate, retentionStep } from "./retention";

const now = new Date("2026-12-11T00:00:00Z");
const at = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();

describe("keeping and removing videos", () => {
  it("gives notice a month ahead, once", () => {
    expect(retentionStep({ retentionUntil: at(31), noticeAt: null }, now)).toBeNull();
    expect(retentionStep({ retentionUntil: at(30), noticeAt: null }, now)).toBe("notice");
    expect(retentionStep({ retentionUntil: at(20), noticeAt: at(-10) }, now)).toBeNull();
  });
  it("removes only when the date has passed and the notice has had its month", () => {
    expect(retentionStep({ retentionUntil: at(0), noticeAt: at(-30) }, now)).toBe("delete");
    expect(retentionStep({ retentionUntil: at(-5), noticeAt: at(-10) }, now)).toBeNull();
    expect(retentionStep({ retentionUntil: at(-90), noticeAt: null }, now)).toBe("notice");
    expect(removalDate({ retentionUntil: at(-5), noticeAt: at(-10) }).toISOString()).toBe(at(20));
    expect(removalDate({ retentionUntil: at(100), noticeAt: null }).toISOString()).toBe(at(100));
  });
  it("keeps for twelve months", () => {
    expect(keptUntil(now).toISOString()).toBe("2027-12-11T00:00:00.000Z");
  });
});
