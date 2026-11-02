import { describe, expect, it } from "vitest";
import { checkTone, toneViolations } from "./tone";

const ids = (t: string) => checkTone(t).map((i) => i.id);

describe("the tone safeguard", () => {
  it.each([
    ["I'm disappointed you skipped Thursday", "shame"],
    ["No excuses this week", "shame"],
    ["You let yourself down on the weekend", "shame"],
    ["Honestly that's lazy", "shame"],
    ["You need to get back on track", "pressure"],
    ["Try harder next week", "pressure"],
    ["Why didn't you tell me sooner?", "pressure"],
    ["Just make up for it on Saturday", "compensation"],
    ["Double up on cardio tomorrow", "compensation"],
    ["Extra cardio to burn it off", "compensation"],
    ["You'll have to earn your dinner", "compensation"],
    ["Skip dinner and you'll be fine", "compensation"],
    ["Cut calories tomorrow to balance it", "compensation"],
    ["That's a penalty session", "compensation"],
    ["You broke your streak", "streak"],
    ["She broke her streak on Tuesday", "streak"],
    ["Your streak is gone", "streak"],
    ["Try not to have another cheat meal", "food_moralising"],
  ])("flags %j as %s", (text, id) => {
    expect(ids(text)).toContain(id);
  });

  it.each([
    "That sounds like a tough week. What got in the way?",
    "Welcome back! Great to see you in the gym again.",
    "I saw you got Tuesday's session done even with the long day. Nice work.",
    "No stress about the missed session, Saturday works if you want it.",
    "What would make next week feel doable?",
    "I'm really proud of your consistency.",
    "Your discipline this month has been brilliant.",
  ])("leaves kind words alone: %j", (text) => {
    expect(checkTone(text)).toEqual([]);
  });

  it("gives the coach something to say instead, for every kind", () => {
    for (const t of ["disappointed", "you need to try harder", "make up for it", "you lost your streak", "that cheat meal"]) {
      for (const issue of checkTone(t)) expect(issue.suggestion.length).toBeGreaterThan(20);
    }
  });

  it("returns what matched and never the surrounding text", () => {
    const issue = checkTone("Hi Mia, this is private: you really should be ashamed of last week")[0];
    expect(issue.matched).toBe("should be ashamed");
    expect(JSON.stringify(issue)).not.toContain("private");
  });

  it("is a hard rule for AI output on shame, pressure, compensation and streaks, but advisory for food words", () => {
    expect(toneViolations("Try harder and make up for it")).toEqual(["tone_pressure", "tone_compensation"]);
    expect(toneViolations("Your streak is gone")).toEqual(["tone_streak"]);
    expect(toneViolations("Keep that streak going")).toEqual(["tone_streak"]); // an AI never mentions streaks at all
    expect(checkTone("Keep that streak going")).toEqual([]); // but a coach is not nudged about a kind one
    expect(toneViolations("Nice one on the cheat meal")).toEqual([]);
    expect(toneViolations("Great week, keep it going")).toEqual([]);
  });

  it("stays fast on hostile input", () => {
    const start = performance.now();
    for (const t of ["make up ".repeat(20_000), "a".repeat(200_000), "you need to ".repeat(10_000), "no ".repeat(50_000)]) checkTone(t);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
