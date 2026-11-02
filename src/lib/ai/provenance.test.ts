import { describe, expect, it } from "vitest";
import { draftSource } from "./provenance";

const draft = "Hi Mia, thanks for sending your check-in through. Great effort this week, especially on the squats. Let's chat Thursday.";

describe("draftSource", () => {
  it("is unedited when the text is the draft (whitespace and case aside)", () => {
    expect(draftSource(draft, draft)).toBe("ai_unedited");
    expect(draftSource(draft, `  ${draft.toUpperCase()}\n`)).toBe("ai_unedited");
  });
  it("is edited when a meaningful part of the draft survives", () => {
    expect(draftSource(draft, "Hi Mia, thanks for sending your check-in through. Great effort this week! See you Thursday.")).toBe("ai_edited");
    expect(draftSource(draft, `${draft} Also, how is the knee?`)).toBe("ai_edited");
  });
  it("is the coach's own words when they wrote something else entirely", () => {
    expect(draftSource(draft, "Mia, rest up. I'll ring you tomorrow arvo about the plan.")).toBeNull();
  });
  it("is the coach's own words when there was no draft", () => {
    expect(draftSource(null, "Anything")).toBeNull();
    expect(draftSource("", "Anything")).toBeNull();
    expect(draftSource(undefined, "Anything")).toBeNull();
  });
  it("copes with empty and non-Latin text", () => {
    expect(draftSource(draft, "")).toBeNull();
    expect(draftSource("日本語のメッセージ", "日本語のメッセージ")).toBe("ai_unedited");
  });
});
