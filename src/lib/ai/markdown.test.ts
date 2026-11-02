import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

describe("parseMarkdown", () => {
  it("handles paragraphs, bullet lists and bold", () => {
    expect(parseMarkdown("Here is who needs a look:\n\n- **Noah** (score 68)\n- Olivia (score 41)\n\nThat's all.")).toEqual([
      { type: "p", inline: [{ text: "Here is who needs a look:", bold: false }] },
      { type: "ul", items: [[{ text: "Noah", bold: true }, { text: " (score 68)", bold: false }], [{ text: "Olivia (score 41)", bold: false }]] },
      { type: "p", inline: [{ text: "That's all.", bold: false }] },
    ]);
  });

  it("joins consecutive lines into one paragraph and accepts * bullets and CRLF", () => {
    expect(parseMarkdown("one\ntwo")).toEqual([{ type: "p", inline: [{ text: "one", bold: false }, { text: " ", bold: false }, { text: "two", bold: false }] }]);
    expect(parseMarkdown("* a\r\n* b")).toEqual([{ type: "ul", items: [[{ text: "a", bold: false }], [{ text: "b", bold: false }]] }]);
  });

  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "[click me](javascript:alert(1))",
    "![pixel](https://evil.example/p.png)",
    "<a href=\"https://evil.example\">link</a>",
    "javascript:alert(1)",
  ])("keeps %j as plain text: there is no HTML, link or image in the output", (text) => {
    const blocks = parseMarkdown(text);
    const flat = JSON.stringify(blocks);
    // The only shapes are paragraphs and lists of plain text runs, and the original characters survive intact.
    expect(blocks.every((b) => b.type === "p" || b.type === "ul")).toBe(true);
    expect(blocks[0].type === "p" && blocks[0].inline.map((i) => i.text).join("")).toBe(text);
    expect(flat).not.toMatch(/"(href|src|html|dangerouslySetInnerHTML)"/);
  });

  it("does not treat unbalanced or nested markers as bold", () => {
    expect(parseInline("a **b")).toEqual([{ text: "a **b", bold: false }]);
    expect(parseInline("**a** and **b**")).toEqual([{ text: "a", bold: true }, { text: " and ", bold: false }, { text: "b", bold: true }]);
    expect(parseInline("****")).toEqual([{ text: "****", bold: false }]);
  });

  it("returns nothing for empty input", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("\n\n")).toEqual([]);
  });
});
