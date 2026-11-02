import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { F, actorFor, seedFixtures } from "./fixtures";
import { as, createTestDb } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
});

afterAll(async () => {
  await db.close();
});

const MONTH = "2020-01-01T00:00:00Z"; // far enough back to include every fixture row
const summary = (coachId: string) => [`select public.ai_usage_summary($1, $2) as s`, [coachId, MONTH]] as [string, unknown[]];
type Summary = { requests_last_hour: number; requests_last_day: number; requests_this_month: number; tokens_this_month: number; cost_usd_this_month: number };

describe("ai_usage_summary", () => {
  async function addUsage(rows: { outcome: string; input: number; output: number; ago?: string; cost?: number }[]) {
    for (const r of rows) {
      await db.query(
        `insert into public.ai_usage (coach_id, feature, model, input_tokens, output_tokens, cost_usd, outcome, created_at) values ($1, 'ask', 'm', $2, $3, $4, $5, now() - $6::interval)`,
        [F.coachA, r.input, r.output, r.cost ?? null, r.outcome, r.ago ?? "0 seconds"],
      );
    }
  }

  it("counts only requests that reached the model towards the limits, and every token towards the budget", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await addUsage([
        { outcome: "ok", input: 100, output: 50, cost: 0.01 },
        { outcome: "error", input: 10, output: 0 },
        { outcome: "cache_hit", input: 0, output: 0 }, // free: no model call
        { outcome: "limited", input: 0, output: 0 }, // refused before calling: not a request
        { outcome: "ok", input: 200, output: 100, ago: "3 hours", cost: 0.02 }, // today, not this hour
        { outcome: "ok", input: 400, output: 100, ago: "2 days", cost: 0.05 }, // this month only
      ]);
      await s.become(actorFor("coachA"));
      const r = (await s.query<{ s: Summary }>(...summary(F.coachA))).rows[0].s;
      // the fixture's own row (1200 + 300 tokens, 'ok') is also in there
      expect(r.requests_last_hour).toBe(3); // fixture ok + ok + error
      expect(r.requests_last_day).toBe(4);
      expect(r.requests_this_month).toBe(5);
      expect(r.tokens_this_month).toBe(1500 + 150 + 10 + 300 + 500);
      expect(Number(r.cost_usd_this_month)).toBeCloseTo(0.08, 5);
    });
  });

  it("a coach asking about someone else's id sees zeros (RLS still applies inside the function)", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = (await s.query<{ s: Summary }>(...summary(F.coachB))).rows[0].s;
      expect(r.requests_this_month).toBe(0);
      expect(r.tokens_this_month).toBe(0);
    });
  });

  it("is not callable by anonymous visitors, but is by the server", async () => {
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(...summary(F.coachA))).ok).toBe(false));
    await as(db, { kind: "superuser" }, async (s) => expect(Number((await s.query<{ s: Summary }>(...summary(F.coachB))).rows[0].s.tokens_this_month)).toBe(1100));
  });

  it("ignores usage before the month started", async () => {
    await as(db, actorFor("coachB"), async (s) => {
      const r = (await s.query<{ s: Summary }>(`select public.ai_usage_summary($1, now() + interval '1 day') as s`, [F.coachB])).rows[0].s;
      expect(r.requests_this_month).toBe(0);
    });
  });
});

describe("coach_settings creation", () => {
  it("a coach with no settings row yet can create their own, and only their own", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from public.coach_settings where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("coachA"));
      expect((await s.attempt(`insert into public.coach_settings (coach_id) values ($1)`, [F.coachA])).ok).toBe(true);
      const row = (await s.query<{ ai_enabled: boolean; max_requests_per_hour: number }>(`select ai_enabled, max_requests_per_hour from public.coach_settings where coach_id = $1`, [F.coachA])).rows[0];
      expect(row.ai_enabled, "AI is off until the coach turns it on").toBe(false);
      expect(row.max_requests_per_hour).toBeGreaterThan(0);
    });
  });
});

describe("weekly digest approval", () => {
  it("stamps who approved it and when; the coach cannot supply either", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.weekly_digests set status = 'approved' where id = $1`, [F.digA2]);
      const d = (await s.query<{ approved_by: string; approved_at: string | null }>(`select approved_by, approved_at from public.weekly_digests where id = $1`, [F.digA2])).rows[0];
      expect(d.approved_by).toBe(F.coachA);
      expect(d.approved_at).not.toBeNull();
    });
  });

  it("the client sees it only once approved", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.become(actorFor("a2"));
      expect(await s.count("public.weekly_digests", `id = '${F.digA2}'`)).toBe(0);
      await s.become({ kind: "superuser" });
      await s.query(`update public.weekly_digests set status = 'approved', approved_at = now() where id = $1`, [F.digA2]);
      await s.become(actorFor("a2"));
      expect(await s.count("public.weekly_digests", `id = '${F.digA2}'`)).toBe(1);
    });
  });

  it("a retracted digest disappears from the client again", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.weekly_digests set status = 'discarded' where id = $1`, [F.digA1]);
      await s.become(actorFor("a1"));
      expect(await s.count("public.weekly_digests", `id = '${F.digA1}'`)).toBe(0);
    });
  });

  it("the server (service role) can still write stats and provenance", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const r = await s.attempt(`update public.weekly_digests set stats = '{"sessions":5}', ai_assisted = true, model = 'm' where id = $1`, [F.digA1d]);
      expect(r.ok && r.affected).toBe(1);
    });
  });
});

describe("insight ratings", () => {
  it("stamps feedback_at when rated and clears it when the rating is withdrawn", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.ai_insights set feedback = 1 where id = $1`, [F.insA1]);
      let r = (await s.query<{ feedback_at: string | null }>(`select feedback_at from public.ai_insights where id = $1`, [F.insA1])).rows[0];
      expect(r.feedback_at).not.toBeNull();
      await s.query(`update public.ai_insights set feedback = null where id = $1`, [F.insA1]);
      r = (await s.query<{ feedback_at: string | null }>(`select feedback_at from public.ai_insights where id = $1`, [F.insA1])).rows[0];
      expect(r.feedback_at).toBeNull();
    });
  });
});

describe("deleting a client", () => {
  it("removes what the AI said about them, but keeps the coach's usage log (with the client detached)", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      expect(await s.count("public.ai_insights", `client_id = '${F.clientA1}'`)).toBeGreaterThan(0);
      expect(await s.count("public.weekly_digests", `client_id = '${F.clientA1}'`)).toBeGreaterThan(0);
      await s.query(`delete from public.clients where id = $1`, [F.clientA1]);
      expect(await s.count("public.ai_insights", `client_id = '${F.clientA1}'`)).toBe(0);
      expect(await s.count("public.weekly_digests", `client_id = '${F.clientA1}'`)).toBe(0);
      const usage = (await s.query<{ client_id: string | null }>(`select client_id from public.ai_usage where id = $1`, [F.usageA])).rows[0];
      expect(usage.client_id).toBeNull();
    });
  });

  it("keeps the coach-level insights (no client attached)", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from public.clients where id = $1`, [F.clientA1]);
      expect(await s.count("public.ai_insights", `id = '${F.insAsk}'`)).toBe(1);
    });
  });
});
