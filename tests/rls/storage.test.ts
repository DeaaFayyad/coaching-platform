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

const objects = (name: string) => `bucket_id = 'progress-photos' and name = '${name}'`;
const A1_FILE = `${F.clientA1}/p1.jpg`;
const A2_FILE = `${F.clientA2}/p1.jpg`;
const B1_FILE = `${F.clientB1}/p1.jpg`;

describe("progress-photos bucket", () => {
  it("is private, size-limited and restricted to images", async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'progress-photos'`)).rows[0];
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(5 * 1024 * 1024);
    expect(b.allowed_mime_types).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });

  it("a client reads only their own photos; their coach reads all their clients' photos", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(A2_FILE))).toBe(0);
      expect(await s.count("storage.objects", objects(B1_FILE))).toBe(0);
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(A2_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(B1_FILE))).toBe(0);
    });
    await as(db, actorFor("coachB"), async (s) => {
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(0);
      expect(await s.count("storage.objects", objects(B1_FILE))).toBe(1);
    });
  });

  it("strangers and anonymous visitors see nothing", async () => {
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("storage.objects")).toBe(0));
    await as(db, { kind: "anon" }, async (s) => expect(await s.count("storage.objects")).toBe(0));
  });

  it("a client can upload only into their own folder", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const ok = await s.attempt(`insert into storage.objects (bucket_id, name) values ('progress-photos', $1)`, [`${F.clientA1}/new.jpg`]);
      expect(ok.ok, ok.error).toBe(true);
      for (const name of [`${F.clientA2}/sneaky.jpg`, `${F.clientB1}/sneaky.jpg`, "not-a-uuid/x.jpg", "loose-file.jpg", `${F.clientA1.toUpperCase()}x/y.jpg`]) {
        const r = await s.attempt(`insert into storage.objects (bucket_id, name) values ('progress-photos', $1)`, [name]);
        expect(r.ok, `should refuse ${name}`).toBe(false);
      }
    });
  });

  it("a coach cannot upload or delete a client's photos", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('progress-photos', $1)`, [`${F.clientA1}/coach.jpg`])).ok).toBe(false);
      const del = await s.attempt(`delete from storage.objects where bucket_id = 'progress-photos' and name = $1`, [A1_FILE]);
      expect(del.ok && del.affected === 0 || !del.ok).toBe(true);
      await s.become({ kind: "superuser" });
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(1);
    });
  });

  it("a client can delete their own photo but not another client's", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const own = await s.attempt(`delete from storage.objects where bucket_id = 'progress-photos' and name = $1`, [A1_FILE]);
      expect(own.ok && own.affected === 1).toBe(true);
      const other = await s.attempt(`delete from storage.objects where bucket_id = 'progress-photos' and name = $1`, [A2_FILE]);
      expect(other.ok && other.affected === 0 || !other.ok).toBe(true);
    });
  });

  it("other buckets are not covered by these policies", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`insert into storage.buckets (id, name) values ('other', 'other')`);
      await s.query(`insert into storage.objects (bucket_id, name) values ('other', $1)`, [A1_FILE]);
      await s.become(actorFor("a1"));
      expect(await s.count("storage.objects", `bucket_id = 'other'`)).toBe(0);
    });
  });
});
