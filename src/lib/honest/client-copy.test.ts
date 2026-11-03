import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * What a client reads never says they owe something: no "due", "overdue", "missed" or "still to do". A lapse is met with
 * "ready when you are". This scans the client-facing screens for those words as people would read them (visible text, not
 * state names like `"missed"` or `due_today` in code).
 */
const root = path.resolve(__dirname, "../../..");
const DIRS = ["src/app/(client)", "src/components/client", "src/components/habits", "src/components/hub", "src/components/honest", "src/components/recaps", "src/components/nutrition", "src/components/progress"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(p) && !/\.test\./.test(p) ? [p] : [];
  });
}

/** Visible text: JSX text between tags, and string literals that start with a capital letter or contain a space. */
function visibleStrings(source: string): string[] {
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const out: string[] = [];
  for (const m of noComments.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) if (!/===|!==|=>|\)\s*:|\?\s*\(/.test(m[1])) out.push(m[1]);
  for (const m of noComments.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) if (/\s/.test(m[2]) || /^[A-Z]/.test(m[2])) out.push(m[2]);
  return out;
}

const FORBIDDEN = /\b(?:overdue|missed|due\s+(?:today|yesterday|tomorrow|\d+|on)|is\s+due|are\s+due|nothing\s+is\s+due|still\s+to\s+do|you\s+owe|behind\s+on|fell\s+behind)\b|^\s*due\b/i;

describe("client-facing screens never say a client owes something", () => {
  const found: string[] = [];
  for (const d of DIRS) {
    for (const f of files(path.join(root, d))) {
      for (const s of visibleStrings(readFileSync(f, "utf8"))) if (FORBIDDEN.test(s) && !/stateless|\bmissed\s*:/.test(s)) found.push(`${path.relative(root, f)}: ${s.trim().slice(0, 80)}`);
    }
  }
  it("finds none", () => {
    expect(found).toEqual([]);
  });
});
