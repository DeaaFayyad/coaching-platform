import { describe, expect, it } from "vitest";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { RISK_CONFIG } from "../../src/lib/risk/config";
import { scoreClient } from "../../src/lib/risk/score";
import { seedRiskFixture } from "./risk-fixture";

/** Scores for every demo client as the app would on `TODAY`, from the seed rows instead of database reads. */
function scoresOn(TODAY: string) {
  const { expected } = seedRiskFixture(TODAY);
  return Object.fromEntries(DEMO_CLIENTS.map((c) => [c.slug, scoreClient(expected[c.slug])]));
}

const WEEK = [
  "2026-11-02",
  "2026-11-03",
  "2026-11-04",
  "2026-11-05",
  "2026-11-06",
  "2026-11-07",
  "2026-11-08",
]; // Monday to Sunday

describe.each(WEEK)(
  "the demo clients' risk scores on %s tell the story the seed is built around",
  (day) => {
    const scores = scoresOn(day);

    it("are not all the same (an empty database scores everyone alike)", () => {
      expect(
        new Set(Object.values(scores).map((s) => s.score)).size,
      ).toBeGreaterThanOrEqual(4);
    });

    it("rank the two slipping clients above everyone else", () => {
      const ranked = Object.entries(scores)
        .sort((a, b) => b[1].score - a[1].score)
        .map(([slug]) => slug);
      expect(ranked.slice(0, 2).sort()).toEqual(["noah", "olivia"]);
    });

    it("put Olivia and Noah at 'At risk' or worse, with a reason, and keep the consistent clients and the new client on track", () => {
      for (const slug of ["olivia", "noah"]) {
        expect(scores[slug].score, slug).toBeGreaterThanOrEqual(
          RISK_CONFIG.levels.high,
        );
        expect(scores[slug].reason, slug).not.toBe("");
      }
      for (const slug of ["mia", "liam", "chloe"])
        expect(scores[slug].score, slug).toBeLessThan(
          RISK_CONFIG.levels.medium,
        );
    });
  },
);
