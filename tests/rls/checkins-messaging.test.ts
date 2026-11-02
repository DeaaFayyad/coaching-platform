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

const today = () => new Date().toISOString().slice(0, 10);
const submit = (checkInId: string, answers: unknown[], on = today()): [string, unknown[]] => [`select public.submit_check_in($1, $2::jsonb, $3::date)`, [checkInId, JSON.stringify(answers), on]];

describe("submit_check_in", () => {
  it("replaces draft answers, records linked metrics and submits atomically", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(...submit(F.ciA1p, [
        { question_id: "q_weight", value_number: 81.5 },
        { question_id: "q_energy", value_number: 7 },
        { question_id: "q_notes", value_text: "Felt good" },
      ]));
      expect(r.ok, r.error).toBe(true);

      const ci = (await s.query<{ state: string; review_status: string; submitted_at: string | null }>(`select state, review_status, submitted_at from public.check_ins where id = $1`, [F.ciA1p])).rows[0];
      expect(ci.state).toBe("submitted");
      expect(ci.review_status).toBe("new");
      expect(ci.submitted_at).not.toBeNull();

      const answers = (await s.query<{ question_id: string; question_label: string; question_type: string; value_text: string | null }>(`select question_id, question_label, question_type, value_text from public.check_in_answers where check_in_id = $1 order by question_id`, [F.ciA1p])).rows;
      expect(answers.map((a) => a.question_id)).toEqual(["q_energy", "q_notes", "q_weight"]);
      // The question label and type are copied from the frozen snapshot, never trusted from the caller.
      expect(answers.find((a) => a.question_id === "q_weight")).toMatchObject({ question_label: "Weight (kg)", question_type: "number" });
      expect(answers.find((a) => a.question_id === "q_notes")?.value_text).toBe("Felt good"); // the earlier draft was replaced

      const metric = (await s.query<{ weight_kg: string }>(`select weight_kg from public.body_metrics where client_id = $1 and measured_on = $2`, [F.clientA1, today()])).rows[0];
      expect(Number(metric.weight_kg)).toBe(81.5);
    });
  });

  it("updates only the linked metric when the day already has measurements", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from public.body_metrics where client_id = $1 and measured_on = $2`, [F.clientA1, today()]); // a fixture may share the date
      await s.query(`insert into public.body_metrics (client_id, measured_on, weight_kg, waist_cm) values ($1, $2, 90, 88)`, [F.clientA1, today()]);
      await s.become(actorFor("a1"));
      const r = await s.attempt(...submit(F.ciA1p, [{ question_id: "q_weight", value_number: 81.5 }]));
      expect(r.ok, r.error).toBe(true);
      const m = (await s.query<{ weight_kg: string; waist_cm: string }>(`select weight_kg, waist_cm from public.body_metrics where client_id = $1 and measured_on = $2`, [F.clientA1, today()])).rows[0];
      expect(Number(m.weight_kg)).toBe(81.5);
      expect(Number(m.waist_cm)).toBe(88);
    });
  });

  it("is all-or-nothing: a bad answer leaves the check-in pending and writes nothing", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(...submit(F.ciA1p, [{ question_id: "q_energy", value_number: 7 }, { question_id: "q_weight", value_number: 5 }]));
      expect(r.ok).toBe(false); // 5 kg violates the body_metrics range check
      const ci = (await s.query<{ state: string }>(`select state from public.check_ins where id = $1`, [F.ciA1p])).rows[0];
      expect(ci.state).toBe("pending");
      // the original draft answer is still there (the failed call rolled back to the savepoint)
      expect(await s.count("public.check_in_answers", `check_in_id = '${F.ciA1p}'`)).toBe(1);
    });
  });

  it("rejects questions that are not on the check-in's own form", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(...submit(F.ciA1p, [{ question_id: "q_made_up", value_text: "x" }]));
      expect(r.ok).toBe(false);
    });
  });

  it.each(["notes", "created_at", 'id"; drop table x; --'])("rejects a linked metric that isn't a body measurement (%s)", async (column) => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`update public.check_ins set form_snapshot = jsonb_set(form_snapshot, '{questions,0,config,linked_metric}', to_jsonb($2::text)) where id = $1`, [F.ciA1p, column]);
      await s.become(actorFor("a1"));
      const r = await s.attempt(...submit(F.ciA1p, [{ question_id: "q_weight", value_number: 80 }]));
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/unknown metric/); // our own whitelist said no, not a lucky type error
    });
  });

  it("will not attach someone else's photo", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(...submit(F.ciA1p, [{ question_id: "q_energy", photo_id: F.photoA2 }]));
      expect(r.ok).toBe(false);
    });
  });

  it("only works on your own pending check-in", async () => {
    // Empty answers, so only the RPC's own ownership/state filter can be what says no.
    await as(db, actorFor("a1"), async (s) => {
      for (const [id, why] of [[F.ciA1s, "already submitted"], [F.ciB1p, "another client's"]] as const) {
        const r = await s.attempt(...submit(id, []));
        expect(r.ok, why).toBe(false);
        expect(r.error, why).toMatch(/check-in not found/);
      }
    });
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(...submit(F.ciA1p, []));
      expect(r.ok, "a coach cannot submit for a client").toBe(false);
      expect(r.error).toMatch(/check-in not found/);
    });
    await as(db, { kind: "anon" }, async (s) => {
      expect((await s.attempt(...submit(F.ciA1p, []))).ok, "anon").toBe(false);
    });
  });

  it("refuses silly dates and oversized payloads", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(...submit(F.ciA1p, [{ question_id: "q_energy", value_number: 1 }], "2020-01-01"))).ok).toBe(false);
      expect((await s.attempt(...submit(F.ciA1p, Array.from({ length: 41 }, () => ({ question_id: "q_energy", value_number: 1 }))))).ok).toBe(false);
      expect((await s.attempt(`select public.submit_check_in($1, '{"not":"an array"}'::jsonb, current_date)`, [F.ciA1p])).ok).toBe(false);
    });
  });
});

describe("mark_thread_read", () => {
  it("marks only the OTHER person's messages in the caller's own thread, and returns the count", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.query<{ n: number }>(`select public.mark_thread_read($1) as n`, [F.thrA1]);
      expect(r.rows[0].n).toBe(1); // the coach's message to A1
      await s.become({ kind: "superuser" });
      const rows = (await s.query<{ id: string; read: boolean }>(`select id, read_at is not null as read from public.messages where thread_id = $1`, [F.thrA1])).rows;
      expect(rows.find((m) => m.id === F.msgA1k)?.read).toBe(true);
      expect(rows.find((m) => m.id === F.msgA1c)?.read, "the client's own message stays unread").toBe(false);
    });
  });

  it("is idempotent", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.query<{ n: number }>(`select public.mark_thread_read($1) as n`, [F.thrA1])).rows[0].n).toBe(1);
      expect((await s.query<{ n: number }>(`select public.mark_thread_read($1) as n`, [F.thrA1])).rows[0].n).toBe(0);
    });
  });

  it("cannot touch a thread the caller isn't in", async () => {
    for (const who of ["a2", "coachB", "b1", "stranger"] as const) {
      await as(db, actorFor(who), async (s) => {
        const r = await s.attempt(`select public.mark_thread_read($1) as n`, [F.thrA1]);
        expect(r.ok && Number(r.rows[0].n)).toBe(0);
        await s.become({ kind: "superuser" });
        expect(await s.count("public.messages", `thread_id = '${F.thrA1}' and read_at is not null`), `${who}`).toBe(0);
      });
    }
  });
});

describe("threads and messages", () => {
  it("a client can open their own thread with their own coach, once", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from public.threads where id = $1`, [F.thrA2]); // A2 has no thread yet
      await s.become(actorFor("a2"));
      const ok = await s.attempt(`insert into public.threads (coach_id, client_id) values ($1, $2)`, [F.coachA, F.clientA2]);
      expect(ok.ok, ok.error).toBe(true);
      const dup = await s.attempt(`insert into public.threads (coach_id, client_id) values ($1, $2)`, [F.coachA, F.clientA2]);
      expect(dup.ok, "one thread per client").toBe(false);
    });
  });

  it("a client cannot open a thread naming a different coach", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`delete from public.threads where id = $1`, [F.thrA2]);
      await s.become(actorFor("a2"));
      const r = await s.attempt(`insert into public.threads (coach_id, client_id) values ($1, $2)`, [F.coachB, F.clientA2]);
      expect(r.ok).toBe(false);
    });
  });

  it("sending a message bumps the thread's last_message_at", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`update public.threads set last_message_at = null where id = $1`, [F.thrA1]);
      await s.become(actorFor("a1"));
      const r = await s.attempt(`insert into public.messages (thread_id, client_id, sender_id, sender_role, body) values ($1, $2, $3, 'client', 'Hello')`, [F.thrA1, F.clientA1, F.a1]);
      expect(r.ok, r.error).toBe(true);
      const after = (await s.query<{ t: string | null }>(`select last_message_at as t from public.threads where id = $1`, [F.thrA1])).rows[0].t;
      expect(after).not.toBeNull();
    });
  });

  it("a read message cannot be un-read, and the recipient cannot clear read_at", async () => {
    await as(db, actorFor("a1"), async (s) => {
      await s.query(`update public.messages set read_at = now() where id = $1`, [F.msgA1k]);
      const r = await s.attempt(`update public.messages set read_at = null where id = $1`, [F.msgA1k]);
      expect(r.ok).toBe(false);
    });
  });

  it("the server (service role) may still edit rows, e.g. when a client's read receipt is backfilled", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const r = await s.attempt(`update public.messages set body = 'edited by the server' where id = $1`, [F.msgA1k]);
      expect(r.ok && r.affected).toBe(1);
    });
  });

  it("a user cannot send a message that is pre-marked as read", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(`insert into public.messages (thread_id, client_id, sender_id, sender_role, body, read_at) values ($1, $2, $3, 'coach', 'x', now())`, [F.thrA1, F.clientA1, F.coachA]);
      expect(r.ok).toBe(false);
    });
  });
});

describe("check-in review state machine", () => {
  it("stamps reviewed_at/by when reviewed, and clears them when set back to new", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.check_ins set review_status = 'reviewed' where id = $1`, [F.ciA1s]);
      let ci = (await s.query<{ reviewed_at: string | null; reviewed_by: string | null }>(`select reviewed_at, reviewed_by from public.check_ins where id = $1`, [F.ciA1s])).rows[0];
      expect(ci.reviewed_at).not.toBeNull();
      expect(ci.reviewed_by).toBe(F.coachA);

      await s.query(`update public.check_ins set review_status = 'new' where id = $1`, [F.ciA1s]);
      ci = (await s.query<{ reviewed_at: string | null; reviewed_by: string | null }>(`select reviewed_at, reviewed_by from public.check_ins where id = $1`, [F.ciA1s])).rows[0];
      expect(ci.reviewed_at).toBeNull();
      expect(ci.reviewed_by).toBeNull();
    });
  });

  it("a coach cannot forge who reviewed it", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.check_ins set review_status = 'reviewed', reviewed_by = $2 where id = $1`, [F.ciA1s, F.coachB]);
      const ci = (await s.query<{ reviewed_by: string | null }>(`select reviewed_by from public.check_ins where id = $1`, [F.ciA1s])).rows[0];
      expect(ci.reviewed_by).toBe(F.coachA);
    });
  });

  it("a pending check-in cannot carry a review status, and a submitted one must have one", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      expect((await s.attempt(`update public.check_ins set review_status = 'new' where id = $1`, [F.ciA1p])).ok).toBe(false);
      expect((await s.attempt(`update public.check_ins set review_status = null where id = $1`, [F.ciA1s])).ok).toBe(false);
    });
  });

  it("the server can mark overdue check-ins as missed", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const r = await s.attempt(`update public.check_ins set state = 'missed' where id = $1`, [F.ciA1p]);
      expect(r.ok && r.affected).toBe(1);
    });
  });
});

describe("message-attachments bucket", () => {
  const objects = (name: string) => `bucket_id = 'message-attachments' and name = '${name}'`;
  const A1_FILE = `${F.clientA1}/m1.jpg`;
  const A2_FILE = `${F.clientA2}/m1.jpg`;
  const B1_FILE = `${F.clientB1}/m1.jpg`;

  it("is private, size-limited and restricted to images", async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'message-attachments'`)).rows[0];
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBeLessThanOrEqual(5 * 1024 * 1024);
    expect(b.allowed_mime_types).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });

  it("both people in a conversation can read it; nobody else can", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(A2_FILE))).toBe(0);
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("storage.objects", objects(A1_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(A2_FILE))).toBe(1);
      expect(await s.count("storage.objects", objects(B1_FILE))).toBe(0);
    });
    await as(db, actorFor("coachB"), async (s) => expect(await s.count("storage.objects", objects(A1_FILE))).toBe(0));
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("storage.objects", `bucket_id = 'message-attachments'`)).toBe(0));
    await as(db, { kind: "anon" }, async (s) => expect(await s.count("storage.objects", `bucket_id = 'message-attachments'`)).toBe(0));
  });

  it("each side can upload into the conversation's folder, and only there", async () => {
    const put = (name: string) => `insert into storage.objects (bucket_id, name) values ('message-attachments', '${name}')`;
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(put(`${F.clientA1}/new.jpg`))).ok).toBe(true);
      for (const name of [`${F.clientA2}/x.jpg`, `${F.clientB1}/x.jpg`, "loose.jpg", "not-a-uuid/x.jpg"]) expect((await s.attempt(put(name))).ok, name).toBe(false);
    });
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.attempt(put(`${F.clientA1}/from-coach.jpg`))).ok).toBe(true);
      expect((await s.attempt(put(`${F.clientB1}/x.jpg`))).ok, "another coach's client").toBe(false);
    });
    await as(db, actorFor("coachB"), async (s) => expect((await s.attempt(put(`${F.clientA1}/x.jpg`))).ok).toBe(false));
  });

  it("nobody can overwrite or delete attachments (they are part of the conversation record)", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const del = await s.attempt(`delete from storage.objects where ${objects(A1_FILE)}`);
      expect(!del.ok || del.affected === 0).toBe(true);
      const upd = await s.attempt(`update storage.objects set name = '${F.clientA1}/renamed.jpg' where ${objects(A1_FILE)}`);
      expect(!upd.ok || upd.affected === 0).toBe(true);
    });
  });
});

describe("realtime publication", () => {
  it("pushes messages and notifications (Realtime still applies RLS) and nothing sensitive besides", async () => {
    const rows = (await db.query<{ tablename: string }>(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).rows;
    expect(rows.map((r) => r.tablename)).toEqual(["messages", "notifications"]);
  });
});
