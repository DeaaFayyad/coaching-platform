import { describe, expect, it } from "vitest";
import { planDayLabel } from "./day-label";

describe("planDayLabel", () => {
  it("does not repeat the day type when the name already says it", () => {
    expect(planDayLabel("Training day", "training")).toBe("Training day");
    expect(planDayLabel("Rest day", "rest")).toBe("Rest day");
    expect(planDayLabel("Heavy training", "training")).toBe("Heavy training");
    expect(planDayLabel("Easy rest", "rest")).toBe("Easy rest");
  });
  it("adds it when the name does not", () => {
    expect(planDayLabel("Day 2", "rest")).toBe("Day 2 · rest day");
    expect(planDayLabel("Monday", "training")).toBe("Monday · training day");
  });
  it("adds nothing for a day with no type, and does not mistake a word that merely contains it", () => {
    expect(planDayLabel("Day 3", null)).toBe("Day 3");
    expect(planDayLabel("Restaurant night", "rest")).toBe("Restaurant night · rest day");
  });
});
