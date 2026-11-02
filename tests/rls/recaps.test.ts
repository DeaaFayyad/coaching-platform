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

describe("recaps: a draft is the coach's until they release it", () => {
  it("a client sees their released recap and never a draft", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const ids = (await s.query<{ id: string }>(`select id from public.recaps order by day_number`)).rows.map((r) => r.id);
      expect(ids).toEqual([F.recapA1r]);
    });
  });

  it("a coach sees drafts and released ones for their own clients only", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.query<{ id: string }>(`select id from public.recaps order by day_number`)).rows.map((r) => r.id)).toEqual([F.recapA1r, F.recapA1d]);
    });
    await as(db, actorFor("coachB"), async (s) => expect((await s.query<{ id: string }>(`select id from public.recaps`)).rows.map((r) => r.id)).toEqual([F.recapB1]));
  });

  it("another client, a stranger and an anonymous visitor see none of it", async () => {
    await as(db, actorFor("a2"), async (s) => expect(await s.count("public.recaps")).toBe(0));
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("public.recaps")).toBe(0));
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(`select * from public.recaps`)).ok).toBe(false));
  });
});

describe("recaps: the numbers are the code's, the words are the coach's", () => {
  it("a coach can reword a draft and release it, and the database stamps the release time", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.recaps set caption = 'Reworded', caption_ai = true where id = $1`, [F.recapA1d]);
      await s.query(`update public.recaps set status = 'released' where id = $1`, [F.recapA1d]);
      const row = (await s.query<{ status: string; released_at: string | null; caption: string }>(`select status, released_at, caption from public.recaps where id = $1`, [F.recapA1d])).rows[0];
      expect(row.status).toBe("released");
      expect(row.released_at).not.toBeNull();
      expect(row.caption).toBe("Reworded");
    });
  });

  it("a coach cannot change the stats, the period or the day number, at any status", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      for (const sql of [`update public.recaps set stats = '{"sessions":99}' where id = $1`, `update public.recaps set period_end = current_date + 5 where id = $1`, `update public.recaps set day_number = 90 where id = $1`]) {
        expect((await s.attempt(sql, [F.recapA1d])).ok, sql).toBe(false);
        expect((await s.attempt(sql, [F.recapA1r])).ok, sql).toBe(false);
      }
    });
  });

  it("a released recap cannot go back to a draft or be reworded; it can only be discarded...", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`update public.recaps set status = 'draft' where id = $1`, [F.recapA1r])).ok).toBe(false);
      expect((await s.attempt(`update public.recaps set caption = 'Sneaky edit' where id = $1`, [F.recapA1r])).ok).toBe(false);
      expect((await s.attempt(`delete from public.recaps where id = $1`, [F.recapA1r])).ok).toBe(true); // a delete of a released recap matches no row
      expect(await s.count("public.recaps", `id = '${F.recapA1r}'`)).toBe(1);
    });
  });

  it("a client cannot change anything about a recap", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`update public.recaps set caption = 'mine' where id = $1`, [F.recapA1r])).ok).toBe(true);
      expect((await s.query<{ caption: string }>(`select caption from public.recaps where id = $1`, [F.recapA1r])).rows[0].caption).toBe("A great first month");
    });
  });

  it("a coach cannot make a recap for someone else's client", async () => {
    await as(db, actorFor("coachB"), async (s) => {
      expect((await s.attempt(`insert into public.recaps (client_id, coach_id, day_number, period_start, period_end) values ($1, $2, 90, current_date - 30, current_date)`, [F.clientA1, F.coachB])).ok).toBe(false);
    });
  });
});

describe("recap shares: the coach can count them and learn nothing else", () => {
  it("a client records a share of their own released recap, but not of a draft or someone else's", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`insert into public.recap_shares (recap_id, client_id) values ($1, $2)`, [F.recapA1r, F.clientA1])).ok).toBe(true);
      expect((await s.attempt(`insert into public.recap_shares (recap_id, client_id) values ($1, $2)`, [F.recapA1d, F.clientA1])).ok).toBe(false);
      expect((await s.attempt(`insert into public.recap_shares (recap_id, client_id) values ($1, $2)`, [F.recapB1, F.clientA1])).ok).toBe(false);
    });
  });

  it("the share table has no column for what was included or where it went", async () => {
    const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'recap_shares' order by 1`)).rows.map((r) => r.column_name);
    expect(cols).toEqual(["client_id", "created_at", "id", "recap_id"]);
  });

  it("a coach counts shares of their own clients' recaps, and a different coach sees none", async () => {
    await as(db, actorFor("coachA"), async (s) => expect(await s.count("public.recap_shares")).toBe(1));
    await as(db, actorFor("coachB"), async (s) => expect(await s.count("public.recap_shares")).toBe(0));
  });

  it("nobody can edit or delete a share", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`delete from public.recap_shares where id = $1`, [F.shareA1])).ok).toBe(true);
      expect(await s.count("public.recap_shares", `id = '${F.shareA1}'`)).toBe(1);
    });
  });
});

describe("analytics events: scoped to the people involved, and no private entry leaves one", () => {
  it("a coach reads events about their own clients only", async () => {
    await as(db, actorFor("coachA"), async (s) => expect((await s.query<{ id: string }>(`select id from public.analytics_events`)).rows.map((r) => r.id)).toEqual([F.evA1]));
    await as(db, actorFor("coachB"), async (s) => expect((await s.query<{ id: string }>(`select id from public.analytics_events`)).rows.map((r) => r.id)).toEqual([F.evB1]));
  });

  it("a client cannot read events (analytics are the coach's), and cannot write an event about someone else", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await s.count("public.analytics_events")).toBe(0);
      expect((await s.attempt(`insert into public.analytics_events (client_id, name) values ($1, 'hub_viewed')`, [F.clientA2])).ok).toBe(false);
      expect((await s.attempt(`insert into public.analytics_events (client_id, name) values ($1, 'hub_viewed')`, [F.clientA1])).ok).toBe(true);
    });
  });

  it("refuses an event name that isn't on the list, and details that are too big to be anything but a flag or a code", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`insert into public.analytics_events (client_id, name) values ($1, 'private_note_written')`, [F.clientA1])).ok).toBe(false);
      expect((await s.attempt(`insert into public.analytics_events (client_id, name, props) values ($1, 'hub_viewed', $2::jsonb)`, [F.clientA1, JSON.stringify({ note: "x".repeat(500) })])).ok).toBe(false);
    });
  });
});
