import { describe, expect, it } from "vitest";
import { congratsDraft } from "./congrats";
import type { MilestoneKind } from "./milestones";

const m = (kind: MilestoneKind, title: string) => ({ kind, title, detail: "" });

describe("congratsDraft", () => {
  it("is specific to what happened", () => {
    expect(congratsDraft(m("pr", "New PR: Back Squat"), "Mia")).toContain("Back Squat");
    expect(congratsDraft(m("sessions", "Your 50th workout"), "Mia")).toContain("50th");
    expect(congratsDraft(m("kg", "10,000 kg lifted in total"), "Mia")).toContain("10,000 kg");
    expect(congratsDraft(m("streak", "8 good weeks in a row"), "Mia")).toContain("8 good weeks in a row");
    expect(congratsDraft(m("checkpoint", "Day 30 with your coach"), "Mia")).toContain("day 30 together");
    expect(congratsDraft(m("comeback", "Welcome back"), "Mia")).toContain("Welcome back");
    expect(congratsDraft(m("early", "Your first workout"), "Mia")).toContain("your first workout");
  });

  it("starts with the client's first name", () => {
    expect(congratsDraft(m("pr", "New PR: Squat"), "Liam")).toMatch(/^Hey Liam,/);
  });

  it("never mentions weight, pressure, comparisons or what is missing", () => {
    const kinds: MilestoneKind[] = ["pr", "sessions", "kg", "streak", "checkpoint", "comeback", "checkins", "early"];
    for (const kind of kinds) {
      const text = congratsDraft(m(kind, "Your 10th workout"), "Sam");
      expect(text, kind).not.toMatch(/weigh|kilo(?!s? lifted)|fat|lose|must|should|need to|catch up|behind|others|other clients|miss|only/i);
      expect(text.length, kind).toBeLessThan(300);
    }
  });
});
