import { describe, expect, it } from "vitest";
import { orphanedPrKeys, testSessions } from "../../scripts/lib/demo-cleanup-plan";
import { buildTrainingData } from "../../scripts/seed/training";
import { createTestDb } from "../rls/harness";
import { COACH_ID, loadIdentity } from "./helpers";

describe("npm run demo:cleanup", () => {
  it("never takes a workout the seed wrote, and takes anything made by hand", async () => {
    const db = await createTestDb();
    const clients = await loadIdentity(db);
    const library = (await db.query<{ id: string; name: string; equipment: string }>("select id, name, equipment from public.exercises where owner_coach_id is null")).rows;
    const seeded = buildTrainingData({ coachId: COACH_ID, today: "2026-11-04", clients, library }).clients.flatMap((c) => c.sessions) as { started_at: string; completed_at: string }[];
    expect(seeded.length).toBeGreaterThan(50);
    expect(testSessions(seeded)).toEqual([]);
    const byHand = [
      { id: "in progress", started_at: "2026-11-05T07:00:00.123+00:00", completed_at: null },
      { id: "quick test", started_at: "2026-11-05T07:00:00.123+00:00", completed_at: "2026-11-05T07:03:10.456+00:00" },
      { id: "no start", started_at: null, completed_at: "2026-11-05T08:00:00+00:00" },
    ];
    expect(testSessions(byHand).map((s) => s.id)).toEqual(["in progress", "quick test", "no start"]);
    await db.close();
  }, 120_000);

  it("drops a PR milestone only when no record of that lift on that day is left", () => {
    const removed = [{ exercise_id: "bench", achieved_on: "2026-11-05" }, { exercise_id: "bench", achieved_on: "2026-11-05" }, { exercise_id: "squat", achieved_on: "2026-11-05" }];
    expect(orphanedPrKeys(removed, [{ exercise_id: "squat", achieved_on: "2026-11-05" }])).toEqual(["pr:bench:2026-11-05"]);
  });
});
