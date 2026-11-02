import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { F, actorFor, seedFixtures } from "./fixtures";
import { as, createTestDb, type Session } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
});
afterAll(async () => {
  await db.close();
});

const SUPER = { kind: "superuser" } as const;
type Row = { client_id: string; last_active_on: string | null; active_days: number };
const activity = async (s: Session, ids: string[], from = "2000-01-01", tz = "Australia/Sydney") => (await s.query<{ a: Row[] }>(`select public.client_activity($1::uuid[], $2::date, $3::text) as a`, [ids, from, tz])).rows[0].a;

async function addEvents(s: Session, clientId: string, userId: string, rows: [string, string][]) {
  for (const [name, at] of rows) await s.query(`insert into public.analytics_events (user_id, client_id, name, created_at) values ($1, $2, $3, $4::timestamptz)`, [userId, clientId, name, at]);
}

describe("client_activity: when did a client last use the app, and on how many days?", () => {
  it("counts days (not events) the client caused, in the coach's timezone, and leaves out what the coach did", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`delete from public.analytics_events where client_id = $1`, [F.clientA1]);
      await addEvents(s, F.clientA1, F.a1, [
        ["app_opened", "2026-10-20T01:00:00Z"],
        ["hub_viewed", "2026-10-20T02:00:00Z"], // same day: one active day
        ["app_opened", "2026-10-21T14:30:00Z"], // 01:30 on the 22nd in Sydney (UTC+11)
        ["quick_log_completed", "2026-10-25T01:00:00Z"],
      ]);
      await addEvents(s, F.clientA1, F.coachA, [
        ["coach_congrats_sent", "2026-11-01T01:00:00Z"],
        ["recap_released", "2026-11-02T01:00:00Z"],
        ["recap_generated", "2026-11-03T01:00:00Z"],
      ]);
      await s.become(actorFor("coachA"));
      const [row] = await activity(s, [F.clientA1]);
      expect(row).toEqual({ client_id: F.clientA1, last_active_on: "2026-10-25", active_days: 3 });
      // The same events seen from Perth (UTC+8) fall on different dates.
      const [perth] = await activity(s, [F.clientA1], "2000-01-01", "Australia/Perth");
      expect(perth.last_active_on).toBe("2026-10-25");
      expect(perth.active_days).toBe(3);
    });
  });

  it("respects the start date", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`delete from public.analytics_events where client_id = $1`, [F.clientA1]);
      await addEvents(s, F.clientA1, F.a1, [["app_opened", "2026-10-20T01:00:00Z"], ["app_opened", "2026-10-25T01:00:00Z"]]);
      await s.become(actorFor("coachA"));
      expect(await activity(s, [F.clientA1], "2026-10-24")).toEqual([{ client_id: F.clientA1, last_active_on: "2026-10-25", active_days: 1 }]);
      expect(await activity(s, [F.clientA1], "2026-12-01")).toEqual([]);
    });
  });

  it("returns only the caller's own clients: another coach, a client and a stranger see nothing, and anonymous visitors cannot call it", async () => {
    const seed = async (s: Session) => {
      await s.query(`delete from public.analytics_events`);
      await addEvents(s, F.clientA1, F.a1, [["app_opened", "2026-10-25T01:00:00Z"]]);
      await addEvents(s, F.clientB1, F.b1, [["app_opened", "2026-10-26T01:00:00Z"]]);
    };
    await as(db, SUPER, async (s) => {
      await seed(s);
      await s.become(actorFor("coachA"));
      expect((await activity(s, [F.clientA1, F.clientB1])).map((r) => r.client_id)).toEqual([F.clientA1]);
      await s.become(SUPER);
      await s.become(actorFor("coachB"));
      expect((await activity(s, [F.clientA1, F.clientB1])).map((r) => r.client_id)).toEqual([F.clientB1]);
      await s.become(actorFor("a1"));
      expect(await activity(s, [F.clientA1])).toEqual([]);
      await s.become(actorFor("stranger"));
      expect(await activity(s, [F.clientA1])).toEqual([]);
    });
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(`select public.client_activity($1::uuid[], '2000-01-01'::date)`, [[F.clientA1]])).ok).toBe(false));
  });

  it("is not a definer function: it adds no access that row-level security does not already give", async () => {
    const rows = (await db.query<{ prosecdef: boolean }>(`select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'client_activity'`)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].prosecdef).toBe(false);
  });
});

describe("quick-log dates for the risk score: the coach's session and the job's direct read agree, and neither sees a private day", () => {
  it("the same days and the same latest date, however each client's days went", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`delete from public.quick_logs where client_id = $1`, [F.clientA1]);
      // Two shared days (one off, one on plan), and one private day that must not be counted by either path.
      await s.query(`insert into public.quick_logs (client_id, log_date, training, visibility, created_at) values
        ($1, current_date - 9, 'off', 'coach', now() - interval '9 days'),
        ($1, current_date - 6, 'on_plan', 'coach', now() - interval '6 days'),
        ($1, current_date - 3, 'off', 'private', now() - interval '3 days')`, [F.clientA1]);

      // The job's way: direct, shared only, dates only.
      const direct = (await s.query<{ client_id: string; log_date: string }>(`select client_id, log_date::text from public.quick_logs where client_id = $1 and visibility = 'coach' and log_date >= current_date - 60`, [F.clientA1])).rows;
      const dates = [...new Set(direct.map((r) => r.log_date))].sort();

      // The coach's way: the reviewed function.
      await s.become(actorFor("coachA"));
      const fn = (await s.query<{ a: { client_id: string; days_logged: number; last_logged_on: string }[] }>(`select public.quick_log_activity($1::uuid[], current_date - 60) as a`, [[F.clientA1]])).rows[0].a;
      expect(fn).toEqual([{ client_id: F.clientA1, days_logged: dates.length, last_logged_on: dates[dates.length - 1] }]);
      expect(dates).toHaveLength(2);
    });
  });
});
