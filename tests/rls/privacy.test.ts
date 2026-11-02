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

describe("coach-private data is never in a table a client can read", () => {
  it("no table a client can read has a column that looks coach-private (this once let a client read a coach's check-in notes)", async () => {
    const readable: string[] = [];
    for (const table of Object.keys(matrix)) {
      await as(db, actorFor("a1"), async (s) => {
        if ((await s.count(`public.${table}`)) > 0) readable.push(table);
      });
    }
    expect(readable.length, "the walk found client-readable tables").toBeGreaterThan(10);
    const cols = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name = any($1) and column_name ~* '(coach.*note|private|internal|secret)'`,
      [readable],
    );
    expect(cols.rows).toEqual([]);
  });

  it("a client reading their own check-in gets nothing the coach wrote privately", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const row = await s.query<{ j: string }>(`select to_jsonb(c)::text as j from public.check_ins c where id = $1`, [F.ciA1s]);
      expect(row.rows).toHaveLength(1);
      expect(row.rows[0].j).not.toContain("PRIVATE");
      expect(await s.count("public.check_in_notes")).toBe(0);
    });
  });

  it("the coach still reads their own note", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.query<{ notes: string }>(`select notes from public.check_in_notes where check_in_id = $1`, [F.ciA1s])).rows[0].notes).toContain("PRIVATE");
    });
  });
});

describe("deleting a client's account removes everything about them", () => {
  it("every foreign key to clients either cascades or (for the usage log only) detaches", async () => {
    const fks = await db.query<{ tbl: string; col: string; del: string }>(
      `select c.conrelid::regclass::text as tbl, a.attname as col, c.confdeltype::text as del
       from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
       where c.contype = 'f' and c.confrelid = 'public.clients'::regclass and a.attname = 'client_id'`,
    );
    expect(fks.rows.length).toBeGreaterThan(20);
    const notCascading = fks.rows.filter((r) => r.del !== "c").map((r) => `${r.tbl}.${r.col} (${r.del})`);
    expect(notCascading).toEqual(["ai_usage.client_id (n)"]);
  });

  it("after the client row is deleted no table still holds a row for them", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const tables = (await s.query<{ table_name: string }>(`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'client_id'`)).rows.map((r) => r.table_name);
      await s.query(`delete from public.clients where id = $1`, [F.clientA1]);
      const left: string[] = [];
      for (const t of tables) {
        const n = Number((await s.query<{ n: number }>(`select count(*)::int as n from public.${t} where client_id = $1`, [F.clientA1])).rows[0].n);
        if (n > 0) left.push(`${t}: ${n}`);
      }
      expect(left).toEqual([]);
    });
  });

  it("deleting the client row and then the login removes the profile and everything addressed to it", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`insert into public.notifications (recipient_id, type, title) values ($1, 'new_message', 'hi')`, [F.a1]);
      await s.query(`delete from public.clients where id = $1`, [F.clientA1]);
      await s.query(`delete from auth.users where id = $1`, [F.a1]);
      expect(await s.count("public.profiles", `id = '${F.a1}'`)).toBe(0);
      expect(await s.count("public.notifications", `recipient_id = '${F.a1}'`)).toBe(0);
      expect(await s.count("public.messages", `sender_id = '${F.a1}'`)).toBe(0);
    });
  });

  it("the ORDER matters: deleting the login first would leave the client's data behind, which is why the code deletes the client row first", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from auth.users where id = $1`, [F.a1]);
      expect(await s.count("public.clients", `id = '${F.clientA1}'`), "the client row survives").toBe(1);
      expect(await s.count("public.check_ins", `client_id = '${F.clientA1}'`)).toBeGreaterThan(0);
    });
  });
});
