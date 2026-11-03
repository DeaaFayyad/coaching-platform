import { describe, expect, it } from "vitest";
import { checkNotes, findQuote } from "./attention-notes";

const answers = ["Work was busy.", "My knee has been really sore on the stairs, and I'm not sleeping well", "All fine otherwise"];

describe("quotes the AI points to", () => {
  it("are found word for word in what the client wrote, and the client's own wording is what comes back", () => {
    expect(findQuote("my KNEE has been really sore on the stairs", answers)).toBe("My knee has been really sore on the stairs");
    expect(findQuote("“really sore on the stairs”", answers)).toBe("really sore on the stairs");
    expect(findQuote("I’m not sleeping well", answers)).toBe("I'm not sleeping well"); // curly and straight quotes are the same to a reader
  });

  it("are dropped when they do not appear, are invented, or are too short to mean anything", () => {
    expect(findQuote("my shoulder is dislocated", answers)).toBeNull();
    expect(findQuote("knee sore stairs not sleeping", answers)).toBeNull(); // the words, but not the client's sentence
    expect(findQuote("ok", answers)).toBeNull();
    expect(findQuote("", answers)).toBeNull();
    expect(findQuote("sore", answers)).toBeNull();
  });

  it("cope with regular expression characters", () => {
    expect(findQuote("(really) sore*", ["it was (really) sore* today"])).toBe("(really) sore*");
    expect(findQuote("(really) sore?", ["it was (really) sore* today"])).toBeNull();
  });
});

describe("the notes for each flagged category", () => {
  const notes = [
    { category: "injury", quote: "knee has been really sore on the stairs", why: "Mentions pain in their knee that is not settling." },
    { category: "other", quote: "chest pain at night", why: "Says something about chest pain." },
  ];
  it("keep the reason and the verified words, and keep the reason when the words cannot be verified", () => {
    const r = checkNotes(["injury", "other", "self_harm"], notes, answers);
    expect(r.get("injury")).toEqual({ category: "injury", reason: "Mentions pain in their knee that is not settling.", excerpt: "knee has been really sore on the stairs" });
    expect(r.get("other")).toEqual({ category: "other", reason: "Says something about chest pain.", excerpt: null });
    expect(r.has("self_harm")).toBe(false);
  });
});
