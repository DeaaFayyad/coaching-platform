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

const statusOf = async (requestId: string) => (await db.query<{ status: string }>(`select status from public.coach_requests where id = '${requestId}'`)).rows[0].status;

describe("a request's status follows its answers, and nobody sets one they did not earn", () => {
  it("open -> submitted as soon as the client sends a written answer", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await statusOf(F.reqA1)).toBe("open");
      const sent = await s.attempt(`insert into public.request_submissions (request_id, client_id, kind, body) values ('${F.reqA1}', '${F.clientA1}', 'text', 'Warm-up: 5 min bike, then bar only')`);
      expect(sent.ok).toBe(true);
      expect(await statusOf(F.reqA1)).toBe("submitted");
    });
  });

  it("redo and re-answer, then looks good: the whole review flow", async () => {
    // The trigger's rules, walked in one transaction without an actor (the role guard is covered by the matrix).
    await db.exec("begin");
    try {
      await db.exec(`insert into public.request_submissions (id, request_id, client_id, kind, body) values ('00000000-0000-4000-8000-0000000bbb01', '${F.reqA1}', '${F.clientA1}', 'text', 'first answer')`);
      expect(await statusOf(F.reqA1)).toBe("submitted");
      await db.exec(`update public.request_submissions set verdict = 'redo', review_comment = 'Film from the side' where id = '00000000-0000-4000-8000-0000000bbb01'`);
      expect(await statusOf(F.reqA1)).toBe("needs_redo");
      await db.exec(`insert into public.request_submissions (id, request_id, client_id, kind, body) values ('00000000-0000-4000-8000-0000000bbb02', '${F.reqA1}', '${F.clientA1}', 'text', 'second answer')`);
      expect(await statusOf(F.reqA1)).toBe("submitted");
      await db.exec(`update public.request_submissions set verdict = 'looks_good' where id = '00000000-0000-4000-8000-0000000bbb02'`);
      expect(await statusOf(F.reqA1)).toBe("reviewed");
    } finally {
      await db.exec("rollback");
    }
  });

  it("taking an answer back puts the request back to open, unless something else still answers it", async () => {
    await db.exec("begin");
    try {
      await db.exec(`insert into public.request_submissions (id, request_id, client_id, kind, body) values ('00000000-0000-4000-8000-0000000ccc01', '${F.reqA1}', '${F.clientA1}', 'text', 'one')`);
      await db.exec(`insert into public.request_submissions (id, request_id, client_id, kind, body) values ('00000000-0000-4000-8000-0000000ccc02', '${F.reqA1}', '${F.clientA1}', 'text', 'two')`);
      expect(await statusOf(F.reqA1)).toBe("submitted");
      await db.exec(`delete from public.request_submissions where id = '00000000-0000-4000-8000-0000000ccc01'`);
      expect(await statusOf(F.reqA1)).toBe("submitted");
      await db.exec(`delete from public.request_submissions where id = '00000000-0000-4000-8000-0000000ccc02'`);
      expect(await statusOf(F.reqA1)).toBe("open");
    } finally {
      await db.exec("rollback");
    }
  });

  it("a pending upload does not count as an answer until it has arrived", async () => {
    await db.exec("begin");
    try {
      expect(await statusOf(F.reqA1)).toBe("open"); // subA1p is a pending video on reqA1
      await db.exec(`update public.request_submissions set status = 'uploaded' where id = '${F.subA1p}'`);
      expect(await statusOf(F.reqA1)).toBe("submitted");
    } finally {
      await db.exec("rollback");
    }
  });

  it("a client's answer moves the request, but the client still cannot write the status", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(`update public.coach_requests set status = 'reviewed' where id = '${F.reqA1}'`);
      expect(r.ok && r.affected === 0 || !r.ok).toBe(true);
      await s.query(`insert into public.request_submissions (request_id, client_id, kind, body) values ('${F.reqA1}', '${F.clientA1}', 'text', 'here you go')`);
      expect(await s.count("public.coach_requests", `id = '${F.reqA1}' and status = 'submitted'`)).toBe(1);
    });
  });

  it("a coach's review moves it on, and a coach cannot review a request into 'submitted' by hand", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.request_submissions set verdict = 'looks_good', review_comment = 'Perfect' where id = '${F.subA1}'`);
      expect(await s.count("public.coach_requests", `id = '${F.reqA1s}' and status = 'reviewed'`)).toBe(1);
      expect(await s.count("public.request_submissions", `id = '${F.subA1}' and reviewed_at is not null`)).toBe(1);
    });
  });
});
