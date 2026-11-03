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

describe("branding bucket and the coach's logo", () => {
  const logo = (coachId: string, token = "abcdef0123456789") => `${coachId}/logo-${token}.png`;

  it("is public (a logo must load in an email), small, and images only (no SVG)", async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'branding'`)).rows[0];
    expect(b.public).toBe(true);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(1024 * 1024);
    expect(b.allowed_mime_types).toEqual(["image/jpeg", "image/png", "image/webp"]);
    expect(b.allowed_mime_types).not.toContain("image/svg+xml");
  });

  it("a coach can write only into the folder named after their own id", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('branding', $1)`, [logo(F.coachA)])).ok).toBe(true);
      for (const name of [logo(F.coachB), `${F.clientA1}/logo.png`, "logo.png", `${F.coachA}x/logo.png`, `../${F.coachB}/logo.png`]) {
        expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('branding', $1)`, [name])).ok, `should refuse ${name}`).toBe(false);
      }
    });
  });

  it("clients, strangers and anonymous visitors cannot write at all, even into a folder named after themselves", async () => {
    for (const who of ["a1", "stranger"] as const) {
      await as(db, actorFor(who), async (s) => {
        const userId = who === "a1" ? F.a1 : F.stranger;
        expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('branding', $1)`, [logo(userId)])).ok, who).toBe(false);
      });
    }
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('branding', $1)`, [logo(F.coachA)])).ok).toBe(false));
  });

  it("a coach can replace and remove their own logo but not touch another coach's", async () => {
    await db.exec(`insert into storage.objects (bucket_id, name) values ('branding', '${logo(F.coachA)}'), ('branding', '${logo(F.coachB)}') on conflict do nothing`);
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("storage.objects", `bucket_id = 'branding'`)).toBe(1); // sees only their own listing
      const mine = await s.attempt(`delete from storage.objects where bucket_id = 'branding' and name = $1`, [logo(F.coachA)]);
      expect(mine.affected).toBe(1);
      const theirs = await s.attempt(`delete from storage.objects where bucket_id = 'branding' and name = $1`, [logo(F.coachB)]);
      expect(theirs.affected).toBe(0);
    });
    await db.exec(`delete from storage.objects where bucket_id = 'branding'`);
  });

  it("a coach's logo_path must point inside their own folder, and the short name is short", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`update public.coaches set logo_path = $1 where id = $2`, [logo(F.coachA), F.coachA])).ok).toBe(true);
      expect((await s.attempt(`update public.coaches set logo_path = $1 where id = $2`, [logo(F.coachB), F.coachA])).ok).toBe(false);
      expect((await s.attempt(`update public.coaches set logo_path = $1 where id = $2`, ["https://evil.example/x.png", F.coachA])).ok).toBe(false);
      expect((await s.attempt(`update public.coaches set short_name = 'Hayes Coaching' where id = $1`, [F.coachA])).ok).toBe(true);
      expect((await s.attempt(`update public.coaches set short_name = $1 where id = $2`, ["x".repeat(31), F.coachA])).ok).toBe(false);
      expect((await s.attempt(`update public.coaches set short_name = '' where id = $1`, [F.coachA])).ok).toBe(false);
    });
  });
});

describe("session-media bucket (workout photos and videos)", () => {
  const bucket = (name: string) => `bucket_id = 'session-media' and name = '${name}'`;
  const A1 = `${F.clientA1}/${F.sessA1}/${F.mediaA1}.jpg`;
  const A2 = `${F.clientA2}/${F.sessA2}/${F.mediaA2}.jpg`;
  const B1 = `${F.clientB1}/${F.sessB1}/${F.mediaB1}.jpg`;

  it("is private, capped at 100 MB, and only images and videos", async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'session-media'`)).rows[0];
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(100 * 1024 * 1024);
    expect(b.allowed_mime_types).toEqual(expect.arrayContaining(["image/jpeg", "video/mp4"]));
    expect(b.allowed_mime_types.every((m) => m.startsWith("image/") || m.startsWith("video/"))).toBe(true);
  });

  it("a client reads only their own files; their coach reads their clients'; no one else reads any", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(1);
      expect(await s.count("storage.objects", bucket(A2))).toBe(0);
      expect(await s.count("storage.objects", bucket(B1))).toBe(0);
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(1);
      expect(await s.count("storage.objects", bucket(A2))).toBe(1);
      expect(await s.count("storage.objects", bucket(B1))).toBe(0);
    });
    await as(db, actorFor("coachB"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(0);
      expect(await s.count("storage.objects", bucket(B1))).toBe(1);
    });
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("storage.objects", `bucket_id = 'session-media'`)).toBe(0));
    await as(db, { kind: "anon" }, async (s) => expect(await s.count("storage.objects", `bucket_id = 'session-media'`)).toBe(0));
  });

  it("a client uploads only into their own folder; a coach cannot upload or delete at all", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('session-media', $1)`, [`${F.clientA1}/${F.sessA1}/new.mp4`])).ok).toBe(true);
      for (const name of [`${F.clientA2}/${F.sessA2}/x.mp4`, `${F.clientB1}/x.mp4`, "not-a-uuid/x.mp4", "loose.mp4"]) {
        expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('session-media', $1)`, [name])).ok, `should refuse ${name}`).toBe(false);
      }
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('session-media', $1)`, [`${F.clientA1}/${F.sessA1}/coach.jpg`])).ok).toBe(false);
      const del = await s.attempt(`delete from storage.objects where bucket_id = 'session-media' and name = $1`, [A1]);
      expect((del.ok && del.affected === 0) || !del.ok).toBe(true);
    });
  });
});


describe("request-media bucket (coach request answers)", () => {
  const bucket = (name: string) => `bucket_id = 'request-media' and name = '${name}'`;
  const A1 = `${F.clientA1}/${F.reqA1s}/${F.subA1}.jpg`;
  const A2 = `${F.clientA2}/${F.reqA2}/${F.subA2}.jpg`;
  const B1 = `${F.clientB1}/${F.reqB1}/${F.subB1}.jpg`;

  it("is private, capped at 100 MB, and only images and videos", async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'request-media'`)).rows[0];
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(100 * 1024 * 1024);
    expect(b.allowed_mime_types.every((m) => m.startsWith("image/") || m.startsWith("video/"))).toBe(true);
  });

  it("a client reads only their own files; their coach reads their clients'; no one else reads any", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(1);
      expect(await s.count("storage.objects", bucket(A2))).toBe(0);
      expect(await s.count("storage.objects", bucket(B1))).toBe(0);
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(1);
      expect(await s.count("storage.objects", bucket(A2))).toBe(1);
      expect(await s.count("storage.objects", bucket(B1))).toBe(0);
    });
    await as(db, actorFor("coachB"), async (s) => {
      expect(await s.count("storage.objects", bucket(A1))).toBe(0);
      expect(await s.count("storage.objects", bucket(B1))).toBe(1);
    });
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("storage.objects", `bucket_id = 'request-media'`)).toBe(0));
    await as(db, { kind: "anon" }, async (s) => expect(await s.count("storage.objects", `bucket_id = 'request-media'`)).toBe(0));
  });

  it("a client uploads only into their own folder; a coach cannot upload or delete at all", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('request-media', $1)`, [`${F.clientA1}/${F.reqA1}/new.mp4`])).ok).toBe(true);
      for (const name of [`${F.clientA2}/${F.reqA2}/x.mp4`, `${F.clientB1}/x.mp4`, "not-a-uuid/x.mp4", "loose.mp4"]) {
        expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('request-media', $1)`, [name])).ok, `should refuse ${name}`).toBe(false);
      }
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(`insert into storage.objects (bucket_id, name) values ('request-media', $1)`, [`${F.clientA1}/${F.reqA1}/coach.jpg`])).ok).toBe(false);
      const del = await s.attempt(`delete from storage.objects where bucket_id = 'request-media' and name = $1`, [A1]);
      expect((del.ok && del.affected === 0) || !del.ok).toBe(true);
    });
  });
});
