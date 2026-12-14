import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

describe("the demo's shared rate limit (server only)", () => {
  it("allows up to the maximum in a window, counting each bucket on its own", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query("set local role service_role");
      const take = async (bucket: string, max: number) => (await s.query<{ ok: boolean }>("select public.take_demo_rate_limit($1, $2, 3600) as ok", [bucket, max])).rows[0].ok;
      expect([await take("ai:v1", 2), await take("ai:v1", 2), await take("ai:v1", 2)]).toEqual([true, true, false]);
      expect(await take("ai:v2", 2)).toBe(true);
      expect(await take("ai:v2", 0)).toBe(false);
    });
  });

  it("forgets windows older than two days", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query("insert into public.demo_rate_limits (bucket, window_start) values ('old', now() - interval '3 days')");
      await s.query("set local role service_role");
      await s.query("select public.take_demo_rate_limit('new', 5, 60)");
      expect(await s.count("public.demo_rate_limits", "bucket = 'old'")).toBe(0);
    });
  });
});
