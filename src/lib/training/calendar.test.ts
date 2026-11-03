import { describe, expect, it } from "vitest";
import { monthCells, monthStartOf, shiftMonth } from "./calendar";

describe("monthStartOf", () => {
  it("reads a valid month and ignores junk", () => {
    expect(monthStartOf("2026-10", "2026-11-03")).toBe("2026-10-01");
    expect(monthStartOf(undefined, "2026-11-03")).toBe("2026-11-01");
    for (const bad of ["2026-13", "2026-00", "26-10", "2026-10-05", "abc", ""]) expect(monthStartOf(bad, "2026-11-03")).toBe("2026-11-01");
  });
});

describe("shiftMonth", () => {
  it("moves across year ends", () => {
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
    expect(shiftMonth("2026-03-01", -1)).toBe("2026-02-01");
  });
});

describe("monthCells", () => {
  it("starts on Monday and fills whole weeks", () => {
    // 1 November 2026 is a Sunday, so six blanks lead the grid.
    const cells = monthCells("2026-11-01");
    expect(cells.slice(0, 6).every((c) => c === null)).toBe(true);
    expect(cells[6]).toBe("2026-11-01");
    expect(cells.filter(Boolean)).toHaveLength(30);
    expect(cells.length % 7).toBe(0);
  });
  it("needs no leading blanks when the 1st is a Monday", () => {
    const cells = monthCells("2026-06-01");
    expect(cells[0]).toBe("2026-06-01");
    expect(cells.filter(Boolean)).toHaveLength(30);
  });
  it("handles a leap February", () => {
    expect(monthCells("2028-02-01").filter(Boolean)).toHaveLength(29);
  });
});
