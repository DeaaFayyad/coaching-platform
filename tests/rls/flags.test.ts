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

const SUPER = { kind: "superuser" } as const;

const flag = (source: "journal" | "quick_log", sourceId: string, via: "text" | "request" | "ai" = "text") =>
  `insert into public.attention_flags (coach_id, client_id, source_type, source_id, category, detected_by, via, matched)
   values ('${F.coachA}', '${F.clientA1}', '${source}', '${sourceId}', 'disordered_eating', 'rules', '${via}', 'asked for help')`;

describe('a note marked "Just for me" can never put a flag in front of the coach (D-143)', () => {
  it("the database refuses a flag raised from a private journal entry or quick log, even from the server", async () => {
    await as(db, SUPER, async (s) => {
      const journal = await s.attempt(flag("journal", F.jrA1p));
      expect(journal.ok).toBe(false);
      expect(journal.error).toMatch(/Just for me/);
      const quick = await s.attempt(flag("quick_log", F.qlA1p));
      expect(quick.ok).toBe(false);
      expect(quick.error).toMatch(/Just for me/);
      expect(await s.count("public.attention_flags", `source_id in ('${F.jrA1p}', '${F.qlA1p}')`)).toBe(0);
    });
  });

  it("refuses a flag that points at nothing, or at another client's note", async () => {
    await as(db, SUPER, async (s) => {
      expect((await s.attempt(flag("journal", "00000000-0000-4000-8000-0000000000aa"))).ok).toBe(false);
      // B1's shared entry is not A1's.
      expect((await s.attempt(flag("journal", F.jrB1))).ok).toBe(false);
    });
  });

  it("still lets a note the client SHARED raise one, and the coach reads it", async () => {
    await as(db, SUPER, async (s) => {
      expect((await s.attempt(flag("journal", F.jrA1))).ok).toBe(true);
      expect((await s.attempt(flag("quick_log", F.qlA1))).ok).toBe(true);
      await s.become(actorFor("coachA"));
      expect(await s.count("public.attention_flags", `source_id in ('${F.jrA1}', '${F.qlA1}')`)).toBe(2);
    });
  });

  it("a coach cannot write one by hand either: the check sees the private note even though the coach cannot", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      // The coach cannot read it ...
      expect(await s.count("public.journal_entries", `id = '${F.jrA1p}'`)).toBe(0);
      // ... and cannot use its id to raise a flag about it.
      const r = await s.attempt(flag("journal", F.jrA1p));
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/Just for me/);
    });
  });

  it("the one way a private note's existence reaches the coach is the client asking: server only, no words, nothing readable", async () => {
    await as(db, SUPER, async (s) => {
      expect((await s.attempt(flag("journal", F.jrA1p, "request"))).ok).toBe(true);
      await s.become(actorFor("coachA"));
      const rows = (await s.query<{ matched: string; via: string; category: string }>(`select matched, via, category::text from public.attention_flags where source_id = '${F.jrA1p}'`)).rows;
      // The coach sees that the client asked, in the generic words, and still cannot read the note.
      expect(rows).toEqual([{ matched: "asked for help", via: "request", category: "disordered_eating" }]);
      expect(await s.count("public.journal_entries", `id = '${F.jrA1p}'`)).toBe(0);
    });
  });

  it("a signed-in coach cannot pass off their own flag as the client's request", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(flag("journal", F.jrA1p, "request"));
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/server only/);
    });
  });

  it("how a flag came to exist cannot be rewritten", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(flag("journal", F.jrA1));
      await s.become(actorFor("coachA"));
      const r = await s.attempt(`update public.attention_flags set via = 'request' where source_id = '${F.jrA1}'`);
      expect(r.ok).toBe(false);
    });
  });

  it("holds as an invariant over every flag in the table", async () => {
    await as(db, SUPER, async (s) => {
      await s.attempt(flag("journal", F.jrA1));
      await s.attempt(flag("journal", F.jrA1p));
      await s.attempt(flag("quick_log", F.qlA1p));
      const leaks = await s.query<{ n: number }>(
        `select count(*)::int as n from public.attention_flags f
         where f.via <> 'request'
           and ((f.source_type = 'journal' and exists (select 1 from public.journal_entries j where j.id = f.source_id and j.visibility = 'private'))
             or (f.source_type = 'quick_log' and exists (select 1 from public.quick_logs q where q.id = f.source_id and q.visibility = 'private')))`,
      );
      expect(leaks.rows[0].n).toBe(0);
    });
  });
});
