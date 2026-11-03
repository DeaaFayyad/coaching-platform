import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { plural, pluralWord } from "./plural";

describe("plural", () => {
  it("says 1 set and 3 sets, and 0 sets", () => {
    expect([0, 1, 2, 3, 12].map((n) => plural(n, "set"))).toEqual(["0 sets", "1 set", "2 sets", "3 sets", "12 sets"]);
  });
  it("takes an irregular plural", () => {
    expect(plural(1, "entry", "entries")).toBe("1 entry");
    expect(plural(2, "entry", "entries")).toBe("2 entries");
    expect(plural(1, "client is", "clients are")).toBe("1 client is");
    expect(plural(2, "client is", "clients are")).toBe("2 clients are");
  });
  it("gives just the word when the number is shown another way", () => {
    expect([pluralWord(1, "set"), pluralWord(2, "set"), pluralWord(1, "entry", "entries"), pluralWord(0, "entry", "entries")]).toEqual(["set", "sets", "entry", "entries"]);
  });
});

/**
 * A count followed by a bare plural word ("{n} sets", "${n} days") reads "1 sets" when n is 1. This scans the source so a new one
 * cannot slip in: write `plural(n, "set")` instead. (A name or label before the word, as in "Bench sets", is not a count.)
 */
const root = path.resolve(__dirname, "../../..");
const NOUNS = "sets|exercises|workouts|days|weeks|clients|sessions|reps|requests|photos|videos|notes|comments|meals|foods|entries|items|answers|templates|goals|habits|logs|months|minutes|hours|people|milestones|questions|messages|flags|recaps|summaries";
const BARE = new RegExp(`(\\$\\{([^{}]+)\\}|\\{([^{}]+)\\})\\s+(${NOUNS})\\b(?!\\s*=|\\s*\\})`, "g");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return f === "dev" || f === "test" || f === "db" ? [] : files(p);
    return /\.(ts|tsx)$/.test(p) && !/\.test\./.test(p) ? [p] : [];
  });
}

describe("no count is followed by a bare plural word", () => {
  it("finds none", () => {
    const found: string[] = [];
    for (const f of files(path.join(root, "src"))) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const m of line.matchAll(BARE)) {
            const expr = (m[2] ?? m[3]).trim();
            if (/(name|label|title)$/i.test(expr)) continue;
            found.push(`${path.relative(root, f)}:${i + 1}: ${m[0]}`);
          }
        });
    }
    expect(found, "use plural(n, \"word\") so one reads \"1 set\", not \"1 sets\"").toEqual([]);
  });
});
