import { describe, expect, it } from "vitest";
import { habitInputLabel } from "./labels";

describe("habit value box label", () => {
  it("does not repeat the unit the name already says", () => {
    expect(habitInputLabel({ name: "Daily steps", unit: "steps" })).toBe("Daily steps today");
    expect(habitInputLabel({ name: "Steps", unit: "Steps" })).toBe("Steps today");
  });
  it("adds the unit when the name doesn't say it", () => {
    expect(habitInputLabel({ name: "Water", unit: "ml" })).toBe("Water today (ml)");
    expect(habitInputLabel({ name: "Sleep", unit: "hours" })).toBe("Sleep today (hours)");
  });
  it("copes with no unit", () => {
    expect(habitInputLabel({ name: "Stretch", unit: null })).toBe("Stretch today");
    expect(habitInputLabel({ name: "Stretch", unit: "  " })).toBe("Stretch today");
  });
});
