import { describe, expect, it } from "vitest";
import { earlyGaps } from "./early-journey";

const none = { hasWorkout: false, hasMeal: false, hasCheckIn: false };

describe("new clients to nudge", () => {
  it("names what actually hasn't happened, from day 3", () => {
    expect(earlyGaps({ daysIn: 2, ...none })).toEqual([]);
    expect(earlyGaps({ daysIn: 3, ...none })).toEqual(["hasn't logged a workout", "hasn't logged a meal"]);
    expect(earlyGaps({ daysIn: 9, ...none })).toEqual(["hasn't logged a workout", "hasn't logged a meal", "hasn't sent a check-in"]);
  });
  it("says nothing once they've done them", () => {
    expect(earlyGaps({ daysIn: 20, hasWorkout: true, hasMeal: true, hasCheckIn: true })).toEqual([]);
    expect(earlyGaps({ daysIn: 20, hasWorkout: true, hasMeal: false, hasCheckIn: true })).toEqual(["hasn't logged a meal"]);
  });
  it("is only about the first 30 days: a client on day 60, 75 or 88 is never listed", () => {
    for (const daysIn of [31, 60, 75, 88, 120]) expect(earlyGaps({ daysIn, ...none })).toEqual([]);
    expect(earlyGaps({ daysIn: 30, ...none }).length).toBeGreaterThan(0);
  });
});
