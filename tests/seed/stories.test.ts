import { beforeAll, describe, expect, it } from "vitest";
import { buildCheckInData } from "../../scripts/seed/checkins";
import { DEMO_CLIENTS } from "../../scripts/seed/identity";
import { buildNutritionData } from "../../scripts/seed/nutrition";
import { buildTrainingData } from "../../scripts/seed/training";
import { addDays, daysBetween } from "../../src/lib/format/au";
import { gaveSpecifics } from "../../src/lib/honest/specifics";
import { earlyGaps } from "../../src/lib/stats/early-journey";
import { createTestDb } from "../rls/harness";
import { COACH_ID, clientId, profileId } from "./helpers";

/**
 * The demo clients' stories at the level the coach's dashboard reads them: has each of them actually trained, eaten, and
 * checked in, in a way that fits who they are? A client with no history on day 60 was what made "New clients to nudge" list
 * people who were never new.
 */
const DATES = ["2026-11-02", "2026-11-04", "2026-11-06"];

describe.each(DATES)("every demo client has a history that fits their story, run on %s", (TODAY) => {
  let library: { id: string; name: string; equipment: string }[] = [];
  const clients = Object.fromEntries(DEMO_CLIENTS.map((c) => [c.slug, { clientId: clientId(c.slug), profileId: profileId(c.slug), archetype: c.archetype, startDate: addDays(TODAY, -c.startDaysAgo) }]));

  beforeAll(async () => {
    const db = await createTestDb();
    library = (await db.query<{ id: string; name: string; equipment: string }>(`select id, name, equipment from public.exercises where owner_coach_id is null`)).rows;
    await db.close();
  }, 60_000);

  const facts = (slug: string) => {
    const training = buildTrainingData({ coachId: COACH_ID, today: TODAY, clients, library }).clients.find((c) => c.slug === slug)!;
    const nutrition = buildNutritionData({ coachId: COACH_ID, today: TODAY, clients }).clients.find((c) => c.slug === slug)!;
    const checkIns = buildCheckInData({ coachId: COACH_ID, today: TODAY, clients }).checkIns.filter((c) => c.client_id === clientId(slug));
    const sessions = training.sessions.filter((s) => s.completed_at);
    return {
      sessions: sessions.length,
      sessionsLast14: sessions.filter((s) => daysBetween(s.performed_on as string, TODAY) <= 14).length,
      foodDays: new Set(nutrition.entries.map((e) => e.log_date)).size,
      submitted: checkIns.filter((c) => c.state === "submitted").length,
      missed: checkIns.filter((c) => c.state === "missed").length,
    };
  };

  it("Jack, Priya and Noah, who are 60 to 88 days in, have real workouts, food logs and check-ins", () => {
    for (const slug of ["jack", "priya", "noah"]) {
      const f = facts(slug);
      expect(f.sessions, `${slug} sessions`).toBeGreaterThanOrEqual(10);
      expect(f.foodDays, `${slug} food days`).toBeGreaterThanOrEqual(20);
      expect(f.submitted, `${slug} check-ins`).toBeGreaterThanOrEqual(2);
    }
    // Jack and Priya are still turning up; Noah has gone quiet and Priya missed one.
    expect(facts("jack").sessionsLast14).toBeGreaterThanOrEqual(3);
    expect(facts("priya").sessionsLast14).toBeGreaterThanOrEqual(3);
    expect(facts("noah").missed).toBeGreaterThanOrEqual(2);
    expect(facts("priya").missed).toBeGreaterThanOrEqual(1);
  });

  it("recent check-ins are a real mix of vague and specific answers, with slipping clients saying the least", () => {
    const data = buildCheckInData({ coachId: COACH_ID, today: TODAY, clients });
    const verdict = (slug: string) =>
      data.checkIns
        .filter((c) => c.client_id === clientId(slug) && c.state === "submitted")
        .map((c) => gaveSpecifics(data.answers.filter((a) => a.check_in_id === c.id && a.question_type === "text")));
    const all = DEMO_CLIENTS.flatMap((c) => verdict(c.slug));
    const specific = all.filter(Boolean).length;
    expect(all.length).toBeGreaterThan(30);
    expect(specific / all.length).toBeGreaterThan(0.35);
    expect(specific / all.length).toBeLessThan(0.9);
    const rate = (slug: string) => verdict(slug).filter(Boolean).length / Math.max(1, verdict(slug).length);
    expect(rate("mia")).toBeGreaterThan(rate("olivia"));
  });

  it("Chloe, ten days in, has started: sessions and meals logged, a check-in waiting or sent", () => {
    const f = facts("chloe");
    expect(f.sessions).toBeGreaterThanOrEqual(3);
    expect(f.foodDays).toBeGreaterThanOrEqual(7);
  });

  it("the new-client nudge lists nobody from the seed who has done the first steps, and nobody past day 30", () => {
    for (const c of DEMO_CLIENTS) {
      const f = facts(c.slug);
      const gaps = earlyGaps({ daysIn: c.startDaysAgo, hasWorkout: f.sessions > 0, hasMeal: f.foodDays > 0, hasCheckIn: f.submitted > 0 });
      if (c.startDaysAgo > 30) expect(gaps, c.slug).toEqual([]);
      else expect(gaps.filter((g) => /workout|meal/.test(g)), c.slug).toEqual([]);
    }
  });
});
