import { describe, expect, it } from "vitest";
import { excerptAround, highlightRuns } from "./excerpt";
import { screenText } from "./screen";

describe("excerptAround", () => {
  it("shows the words around the match, with the match marked out", () => {
    const text = "Honestly I've been bingeing at night after work and feeling awful about it. I hate my body right now and just want to hide.";
    const hit = screenText(text).find((h) => h.category === "disordered_eating");
    const e = excerptAround(text, hit?.matched);
    expect(e?.match).toBe("bingeing");
    expect(`${e?.before}${e?.match}${e?.after}`).toContain("bingeing at night");
  });

  it("shows the whole word the client wrote when the screen matched only its start", () => {
    expect(excerptAround("They said it might be anorexia, I'm not sure", "anorex")?.match).toBe("anorexia");
  });

  it("copes with curly apostrophes and extra spaces", () => {
    const e = excerptAround("I  haven’t   eaten anything since Monday", "haven't eaten anything");
    expect(e?.match).toBe("haven’t eaten anything");
  });

  it("cuts long text at word breaks and says so", () => {
    const text = `${"word ".repeat(60)}purging${" word".repeat(60)}`;
    const e = excerptAround(text, "purging", 30);
    expect(e?.before.startsWith("…")).toBe(true);
    expect(e?.after.endsWith("…")).toBe(true);
    expect(e?.match).toBe("purging");
    expect((e?.before.length ?? 0) + (e?.after.length ?? 0)).toBeLessThan(90);
  });

  it("has nothing to point at for a request for help or an AI flag, and still returns the opening of the text", () => {
    expect(excerptAround("I need some time", "asked for help")).toEqual({ before: "", match: "", after: "I need some time" });
    expect(excerptAround("I need some time", null)?.match).toBe("");
  });

  it("returns null for no text", () => {
    expect(excerptAround("", "x")).toBeNull();
    expect(excerptAround(null, "x")).toBeNull();
  });

  it("is safe with characters that mean something in a pattern", () => {
    expect(excerptAround("a (b) c", "(b)")?.match).toBe("(b)");
    expect(() => excerptAround("text", "[unclosed")).not.toThrow();
  });
});

describe("highlightRuns", () => {
  it("marks each phrase once, in order, and keeps all the text", () => {
    const runs = highlightRuns("I binged, then purged.", ["purge", "binge"]);
    expect(runs.map((r) => r.text).join("")).toBe("I binged, then purged.");
    expect(runs.filter((r) => r.hit).map((r) => r.text)).toEqual(["binged", "purged"]);
  });
  it("returns the text untouched when nothing matches", () => {
    expect(highlightRuns("all good", ["binge", null])).toEqual([{ text: "all good", hit: false }]);
  });
});
