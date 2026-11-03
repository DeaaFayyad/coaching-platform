import { describe, expect, it } from "vitest";
import { notify } from "@/lib/notifications/content";
import { describeReadiness, isLevel, READINESS } from "@/lib/readiness/spec";
import { commentOnSessionSchema, readinessSchema, toggleReactionSchema } from "@/lib/validation/feedback";
import { countReactions, REACTIONS } from "./spec";

const UUID = "00000000-0000-4000-8000-000000000001";

describe("reactions", () => {
  it("are a small fixed set of warm ones", () => {
    expect(REACTIONS.map((r) => r.key)).toEqual(["thumbs_up", "fire", "strong", "clap"]);
    expect(toggleReactionSchema.safeParse({ session_id: UUID, reaction: "fire" }).success).toBe(true);
    for (const bad of ["thumbs_down", "skull", "", "FIRE"]) expect(toggleReactionSchema.safeParse({ session_id: UUID, reaction: bad }).success).toBe(false);
  });

  it("are counted for the whole workout or for one personal best, and know which is yours", () => {
    const rows = [
      { reaction: "fire", recordId: null, mine: false },
      { reaction: "fire", recordId: null, mine: true },
      { reaction: "clap", recordId: "pr1", mine: false },
      { reaction: "strong", recordId: "pr2", mine: true },
    ];
    const whole = countReactions(rows);
    expect(whole.find((r) => r.key === "fire")).toMatchObject({ count: 2, mine: true });
    expect(whole.find((r) => r.key === "clap")).toMatchObject({ count: 0, mine: false });
    expect(countReactions(rows, "pr1").find((r) => r.key === "clap")).toMatchObject({ count: 1, mine: false });
    expect(countReactions(rows, "pr2").find((r) => r.key === "strong")).toMatchObject({ count: 1, mine: true });
    expect(whole).toHaveLength(4);
  });
});

describe("comments", () => {
  it("say something and stay short", () => {
    expect(commentOnSessionSchema.safeParse({ session_id: UUID, body: "Lovely pace" }).success).toBe(true);
    expect(commentOnSessionSchema.safeParse({ session_id: UUID, body: "   " }).success).toBe(false);
    expect(commentOnSessionSchema.safeParse({ session_id: UUID, body: "x".repeat(501) }).success).toBe(false);
  });
});

describe("readiness", () => {
  it("is three answers of one to three, in plain words", () => {
    expect(READINESS.map((q) => q.key)).toEqual(["sleep", "soreness", "energy"]);
    expect(readinessSchema.safeParse({ sleep: 1, soreness: 3, energy: 2 }).success).toBe(true);
    for (const bad of [{ sleep: 0, soreness: 1, energy: 1 }, { sleep: 4, soreness: 1, energy: 1 }, { sleep: 1.5, soreness: 1, energy: 1 }, { sleep: 1, soreness: 1 }]) expect(readinessSchema.safeParse(bad).success).toBe(false);
    expect([1, 2, 3, 0, 4, "2"].map(isLevel)).toEqual([true, true, true, false, false, false]);
    expect(describeReadiness({ sleep: 2, soreness: 1, energy: 3 })).toBe("Sleep ok · Soreness fresh · Energy high");
  });

  it("makes no score and uses no judging words", () => {
    for (const q of READINESS) for (const o of q.options) expect(o).not.toMatch(/bad|good|poor|fail|score|tired/i);
  });
});

describe("what the new notifications say", () => {
  it("names who, never what", () => {
    const all = [notify.sessionFeedbackToClient("Sam Rivera", "s1"), notify.sessionFeedbackToCoach("Mia Chen", "c1", "s1"), notify.trainingTimeNudge()];
    expect(all.map((n) => n.type)).toEqual(["session_feedback", "session_feedback", "training_time_nudge"]);
    for (const n of all) {
      expect(`${n.title} ${n.body}`).not.toMatch(/streak|missed|overdue|behind|haven't|didn't|should/i);
      expect(n.link).toMatch(/^\/(client|coach)\//);
    }
    expect(all[0].title).toContain("Sam");
    expect(all[2].body).toBe("Ready when you are.");
  });
});
