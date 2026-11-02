import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { F, actorFor, seedFixtures } from "./fixtures";
import { as, createTestDb } from "./harness";
import { matrix } from "./matrix";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
});

afterAll(async () => {
  await db.close();
});

describe("a login with no profile (direct Supabase sign-up) has no access to anything", () => {
  it.each(Object.keys(matrix))("sees zero rows in %s", async (table) => {
    const n = await as(db, actorFor("stranger"), (s) => s.count(`public.${table}`));
    expect(n).toBe(0);
  });

  it("cannot create a coach or client record to bootstrap access", async () => {
    await as(db, actorFor("stranger"), async (s) => {
      const coach = await s.attempt(`insert into public.coaches (id) values ('${F.stranger}')`);
      expect(coach.ok).toBe(false);
      const client = await s.attempt(`insert into public.clients (coach_id, full_name, email) values ('${F.coachA}', 'x', 'x@test.local')`);
      expect(client.ok).toBe(false);
    });
  });
});

describe("anonymous requests", () => {
  it.each(Object.keys(matrix))("cannot read %s", async (table) => {
    await as(db, { kind: "anon" }, async (s) => {
      const r = await s.attempt(`select 1 from public.${table} limit 1`);
      expect(r.ok).toBe(false); // permission denied, not merely "zero rows"
    });
  });
});

describe("privilege escalation attempts", () => {
  it("a coach cannot change their own role to client, or a client to coach", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(`update public.profiles set role = 'client' where id = '${F.coachA}'`);
      expect(r.ok).toBe(false);
    });
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(`update public.profiles set role = 'coach' where id = '${F.a1}'`);
      expect(r.ok).toBe(false);
    });
  });

  it("the API roles are neither superuser nor BYPASSRLS (so RLS always applies to them)", async () => {
    const r = await db.query<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>(
      `select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('anon', 'authenticated') order by 1`,
    );
    expect(r.rows).toEqual([
      { rolname: "anon", rolsuper: false, rolbypassrls: false },
      { rolname: "authenticated", rolsuper: false, rolbypassrls: false },
    ]);
  });
});

describe("derived rows", () => {
  it("creating a client also creates their coach-only private row", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const created = await s.query<{ id: string }>(
        `insert into public.clients (coach_id, full_name, email) values ('${F.coachA}', 'Fresh', 'fresh@test.local') returning id`,
      );
      const id = created.rows[0].id;
      expect(await s.count("public.client_private", `client_id = '${id}'`)).toBe(1);
    });
  });

  it("deleting an un-accepted client removes their invites and private row", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`delete from public.clients where id = '${F.clientA3}'`);
      expect(await s.count("public.invites", `client_id = '${F.clientA3}'`)).toBe(0);
      expect(await s.count("public.client_private", `client_id = '${F.clientA3}'`)).toBe(0);
    });
  });

  it("updated_at moves on update", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const before = await s.query<{ updated_at: string }>(`select updated_at from public.coaches where id = '${F.coachA}'`);
      await s.query(`select pg_sleep(0.01)`);
      await s.query(`update public.coaches set business_name = 'Renamed' where id = '${F.coachA}'`);
      const after = await s.query<{ updated_at: string }>(`select updated_at from public.coaches where id = '${F.coachA}'`);
      expect(new Date(after.rows[0].updated_at).getTime()).toBeGreaterThan(new Date(before.rows[0].updated_at).getTime());
    });
  });
});

describe("the daily job can be run twice because the database refuses duplicates", () => {
  // runDailyJob upserts with ignoreDuplicates / onConflict on exactly these columns. If one of these unique keys is ever
  // dropped, a second run would quietly double-create check-ins, scores or weekly drafts.
  const uniqueOn = async (table: string, columns: string[]) => {
    const r = await db.query<{ cols: string[] }>(
      `select array(select a.attname::text from unnest(i.indkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum order by k.ord) as cols
       from pg_index i where i.indrelid = $1::regclass and i.indisunique and i.indpred is null`,
      [`public.${table}`],
    );
    return r.rows.some((x) => x.cols.length === columns.length && columns.every((c, i) => x.cols[i] === c));
  };

  it.each([
    ["check_ins", ["client_id", "due_on"]],
    ["risk_scores", ["client_id", "scored_on"]],
    ["weekly_digests", ["client_id", "week_start"]],
    ["attention_flags", ["source_type", "source_id", "category"]],
  ])("%s is unique on %j", async (table, columns) => {
    expect(await uniqueOn(table, columns)).toBe(true);
  });
});
