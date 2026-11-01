import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actorFor, seedFixtures } from "./fixtures";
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

// SQLSTATEs that mean "my test statement is broken", not "RLS said no".
const BROKEN_STATEMENT_CODES = new Set(["42601", "42703", "42P01", "42883", "22P02", "42804"]);

describe.each(Object.entries(matrix))("RLS matrix: %s", (table, spec) => {
  it("has fixture data, so 'none' results mean RLS and not an empty table", async () => {
    const n = await as(db, { kind: "superuser" }, (s) => s.count(`public.${table}`));
    expect(n).toBeGreaterThan(0);
  });

  it.each(spec.reads)("read as $actor where $where -> $expect", async (c) => {
    // The row must exist for the superuser, otherwise "none" proves nothing.
    const exists = await as(db, { kind: "superuser" }, (s) => s.count(`public.${table}`, c.where));
    expect(exists, `fixture row for "${c.where}" should exist`).toBeGreaterThan(0);

    const seen = await as(db, actorFor(c.actor), (s) => s.count(`public.${table}`, c.where));
    if (c.expect === "some") expect(seen).toBeGreaterThan(0);
    else expect(seen).toBe(0);
  });

  it.each(spec.denied)("denied: $note", async (c) => {
    await as(db, actorFor(c.actor), async (s) => {
      const r = await s.attempt(c.sql, c.params);
      if (!r.ok) {
        expect(BROKEN_STATEMENT_CODES.has(r.code ?? ""), `statement is broken, not denied: ${r.error}`).toBe(false);
      } else {
        expect(r.affected, "statement ran but should have affected zero rows").toBe(0);
      }
    });
  });

  it.each(spec.allowed)("allowed: $note", async (c) => {
    await as(db, actorFor(c.actor), async (s) => {
      const r = await s.attempt(c.sql, c.params);
      expect(r.ok, r.error).toBe(true);
      expect(r.affected).toBeGreaterThanOrEqual(1);
    });
  });
});
