import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Invisible and bidirectional characters inside source files let code read differently from how it runs
 * ("Trojan Source"), and they are invisible in review. Where one is needed (as in the safety screen and the
 * untrusted-text wrapper) it is written as an escape or built from a code point, so the file itself stays visible.
 */
const FORBIDDEN: [number, number][] = [
  [0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0x9f], // control characters (tab, newline and carriage return are fine)
  [0x061c, 0x061c], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064], [0x2066, 0x2069], [0xfeff, 0xfeff], // zero-width, separators, bidi
];
const isForbidden = (cp: number) => FORBIDDEN.some(([a, b]) => cp >= a && cp <= b);

const ROOTS = ["src", "tests", "scripts", "supabase", ".github"];
const EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".json", ".sql", ".md", ".css", ".yml", ".yaml"]);

function* walk(dir: string): Generator<string> {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (EXTENSIONS.has(path.extname(entry.name))) yield full;
  }
}

describe("source files", () => {
  it("contain no invisible, control or bidirectional characters", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of walk(root)) {
        const lines = fs.readFileSync(file, "utf8").split("\n");
        lines.forEach((line, i) => {
          for (const ch of line) {
            const cp = ch.codePointAt(0) as number;
            if (isForbidden(cp)) offenders.push(`${file}:${i + 1} U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
          }
        });
      }
    }
    expect(offenders).toEqual([]);
  });
});
