import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { F, actorFor, seedFixtures } from "./fixtures";
import { as, createTestDb, type Session } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
});

afterAll(async () => {
  await db.close();
});

const SUPER = { kind: "superuser" } as const;
/** "Today" the way the release rule sees it: in the coach's timezone (Sydney unless set). */
const SYDNEY_TODAY = `(now() at time zone 'Australia/Sydney')::date`;

const journalFor = async (s: Session, clientId: string) => (await s.query<{ body: string }>(`select body from public.journal_entries where client_id = $1 order by created_at`, [clientId])).rows.map((r) => r.body);
const quickFor = async (s: Session, clientId: string) => (await s.query<{ note: string | null }>(`select note from public.quick_logs where client_id = $1 order by log_date`, [clientId])).rows.map((r) => r.note);

describe('"Just for me" is never visible to the coach, however the release rule is set', () => {
  it("not by default, not once released, and not in 'immediately' mode", async () => {
    await as(db, SUPER, async (s) => {
      // A1 has a check-in due today and entries two days old, so the shared entries are released.
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA1)).toEqual(["Struggled with snacking at night"]);
      expect(await quickFor(s, F.clientA1)).toEqual(["Long week at work"]);

      await s.become(SUPER);
      await s.query(`update public.coach_settings set journal_release = 'immediately' where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA1)).toEqual(["Struggled with snacking at night"]);
      expect(await quickFor(s, F.clientA1)).toEqual(["Long week at work"]);
      // The private ones are not there, and they leave no trace in a count either.
      expect(await s.count("public.journal_entries", `client_id = '${F.clientA1}'`)).toBe(1);
      expect(await s.count("public.quick_logs", `client_id = '${F.clientA1}'`)).toBe(1);
    });
  });

  it("cannot be found by searching for its words", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect(await s.count("public.journal_entries", `body ilike '%PRIVATE%'`)).toBe(0);
      expect(await s.count("public.quick_logs", `note ilike '%PRIVATE%'`)).toBe(0);
    });
  });

  it("is still the client's own, in full", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect(await journalFor(s, F.clientA1)).toContain("PRIVATE: something I do not want to share");
      expect(await quickFor(s, F.clientA1)).toContain("PRIVATE: only for me");
    });
  });

  it("a client who shares something sealed and then marks it private takes it away from the coach for good", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`update public.coach_settings set journal_release = 'immediately' where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("a2"));
      await s.query(`update public.journal_entries set visibility = 'private' where id = $1`, [F.jrA2]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual([]);
    });
  });
});

describe("the seal: an entry is hidden from the coach until the check-in is submitted or due", () => {
  it("is sealed when the client's only check-in was due before the entry was written", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect(await journalFor(s, F.clientA2)).toEqual([]);
      expect(await quickFor(s, F.clientA2)).toEqual([]);
    });
    await as(db, actorFor("a2"), async (s) => {
      expect(await journalFor(s, F.clientA2)).toEqual(["SEALED: I skipped Thursday"]);
    });
  });

  it("stays sealed while the next check-in is still in the future", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`insert into public.check_ins (client_id, coach_id, form_id, due_on, state, form_snapshot) values ($1, $2, $3, ${SYDNEY_TODAY} + 3, 'pending', '{"name":"x","questions":[]}')`, [F.clientA2, F.coachA, F.formA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual([]);
    });
  });

  it("is released the moment that check-in is submitted, even before its due date", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`insert into public.check_ins (client_id, coach_id, form_id, due_on, state, review_status, form_snapshot, submitted_at) values ($1, $2, $3, ${SYDNEY_TODAY} + 3, 'submitted', 'new', '{"name":"x","questions":[]}', now())`, [F.clientA2, F.coachA, F.formA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual(["SEALED: I skipped Thursday"]);
      expect(await quickFor(s, F.clientA2)).toEqual(["SEALED: not yet"]);
    });
  });

  it("is released once the check-in is due, whether or not it was submitted", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`insert into public.check_ins (client_id, coach_id, form_id, due_on, state, form_snapshot) values ($1, $2, $3, ${SYDNEY_TODAY}, 'pending', '{"name":"x","questions":[]}')`, [F.clientA2, F.coachA, F.formA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual(["SEALED: I skipped Thursday"]);
    });
  });

  it("does not release an entry because of a check-in that was due BEFORE it was written", async () => {
    await as(db, SUPER, async (s) => {
      // A check-in due and submitted yesterday does nothing for an entry written today.
      await s.query(`insert into public.check_ins (client_id, coach_id, form_id, due_on, state, review_status, form_snapshot, submitted_at) values ($1, $2, $3, ${SYDNEY_TODAY} - 1, 'submitted', 'new', '{"name":"x","questions":[]}', now())`, [F.clientA2, F.coachA, F.formA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual([]);
    });
  });

  it("is released at once in 'immediately' mode", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`update public.coach_settings set journal_release = 'immediately' where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual(["SEALED: I skipped Thursday"]);
      // ...for their own clients only.
      expect(await journalFor(s, F.clientB1)).toEqual([]);
    });
  });

  it("is judged by the coach's own setting: another coach's 'immediately' changes nothing here", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`insert into public.coach_settings (coach_id, journal_release) values ($1, 'immediately') on conflict (coach_id) do update set journal_release = 'immediately'`, [F.coachB]);
      await s.become(actorFor("coachA"));
      expect(await journalFor(s, F.clientA2)).toEqual([]);
    });
  });

  it("in 'immediately' mode a fresh entry can still be fixed for fifteen minutes, then it is a record", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`update public.coach_settings set journal_release = 'immediately' where coach_id = $1`, [F.coachA]);
      await s.query(`insert into public.journal_entries (id, client_id, body, created_at) values ('00000000-0000-4000-8000-0000000000aa', $1, 'old', now() - interval '20 minutes')`, [F.clientA2]);
      await s.become(actorFor("a2"));
      expect((await s.attempt(`update public.journal_entries set body = 'typo fixed' where id = $1`, [F.jrA2])).affected).toBe(1); // written just now
      expect((await s.attempt(`update public.journal_entries set body = 'rewritten' where id = '00000000-0000-4000-8000-0000000000aa'`)).affected).toBe(0); // 20 minutes ago
    });
  });

  it("once released, the client can no longer rewrite or delete what the coach could read; before that they can", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`update public.journal_entries set body = 'changed' where id = $1`, [F.jrA1])).affected).toBe(0);
      expect((await s.attempt(`delete from public.journal_entries where id = $1`, [F.jrA1])).affected).toBe(0);
      // ...nor can they hide it afterwards by flipping it to private.
      expect((await s.attempt(`update public.journal_entries set visibility = 'private' where id = $1`, [F.jrA1])).affected).toBe(0);
    });
    await as(db, actorFor("a2"), async (s) => {
      expect((await s.attempt(`update public.journal_entries set body = 'changed my mind' where id = $1`, [F.jrA2])).affected).toBe(1);
    });
  });
});

describe("what the coach may know before release: that a client logged, never what", () => {
  const activity = (ids: string[], from = "2000-01-01") => [`select public.quick_log_activity($1::uuid[], $2::date) as a`, [ids, from]] as [string, unknown[]];
  type Row = { client_id: string; days_logged: number; last_logged_on: string };

  it("counts the days a client shared a quick log, sealed ones included, and nothing else", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const rows = (await s.query<{ a: Row[] }>(...activity([F.clientA1, F.clientA2]))).rows[0].a;
      const byClient = new Map(rows.map((r) => [r.client_id, r]));
      expect(byClient.get(F.clientA1)?.days_logged).toBe(1); // the private one is not counted
      expect(byClient.get(F.clientA2)?.days_logged).toBe(1); // sealed, but the coach may know it exists
      expect(Object.keys(rows[0]).sort()).toEqual(["client_id", "days_logged", "last_logged_on"]);
      expect(JSON.stringify(rows)).not.toMatch(/SEALED|PRIVATE|note|training|nutrition|reasons/);
    });
  });

  it("only for the caller's own clients", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const rows = (await s.query<{ a: Row[] }>(...activity([F.clientA2, F.clientB1]))).rows[0].a;
      expect(rows.map((r) => r.client_id)).toEqual([F.clientA2]);
    });
    await as(db, actorFor("coachB"), async (s) => expect((await s.query<{ a: Row[] }>(...activity([F.clientA1, F.clientA2]))).rows[0].a).toEqual([]));
  });

  it("not for clients or strangers, and not for anonymous visitors", async () => {
    await as(db, actorFor("a1"), async (s) => expect((await s.query<{ a: Row[] }>(...activity([F.clientA1]))).rows[0].a).toEqual([]));
    await as(db, actorFor("stranger"), async (s) => expect((await s.query<{ a: Row[] }>(...activity([F.clientA1]))).rows[0].a).toEqual([]));
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(...activity([F.clientA1]))).ok).toBe(false));
  });

  it("respects the date window", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect((await s.query<{ a: Row[] }>(...activity([F.clientA1], "2999-01-01"))).rows[0].a).toEqual([]);
    });
  });
});

describe("logging an off day changes nothing anywhere else", () => {
  it("no table other than the log itself is touched by an off-day quick log (no trigger writes a penalty)", async () => {
    await as(db, SUPER, async (s) => {
      const tables = ["milestones", "risk_scores", "attention_flags", "notifications", "habit_logs", "analytics_events"];
      const before = await Promise.all(tables.map((t) => s.count(`public.${t}`)));
      await s.query(`insert into public.quick_logs (client_id, log_date, training, nutrition, reasons) values ($1, current_date - 5, 'off', 'off', array['stress','cravings']::text[])`, [F.clientA1]);
      const after = await Promise.all(tables.map((t) => s.count(`public.${t}`)));
      expect(after).toEqual(before);
    });
  });
});

describe("a client can learn when their coach reads what they share, and only that", () => {
  const release = (s: Session) => s.query<{ r: string }>(`select public.my_journal_release() as r`);

  it("tells a client the setting of their own coach, whatever it is", async () => {
    await as(db, SUPER, async (s) => {
      await s.query(`update public.coach_settings set journal_release = 'at_check_in' where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("a1"));
      expect((await release(s)).rows[0].r).toBe("at_check_in");
      await s.become(SUPER);
      await s.query(`update public.coach_settings set journal_release = 'immediately' where coach_id = $1`, [F.coachA]);
      await s.become(actorFor("a1"));
      expect((await release(s)).rows[0].r).toBe("immediately");
      // A client of a different coach is not told A's setting.
      await s.become(actorFor("b1"));
      expect((await release(s)).rows[0].r).toBe("at_check_in");
      await s.become(SUPER);
      await s.query(`update public.coach_settings set journal_release = 'at_check_in' where coach_id = $1`, [F.coachA]);
    });
  });

  it("gives a coach, a stranger or an anonymous visitor nothing to learn from", async () => {
    await as(db, actorFor("coachA"), async (s) => expect((await release(s)).rows[0].r).toBe("at_check_in"));
    await as(db, actorFor("stranger"), async (s) => expect((await release(s)).rows[0].r).toBe("at_check_in"));
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(`select public.my_journal_release()`)).ok).toBe(false));
  });
});

describe("deleting a client's account removes what they wrote (quick logs, journal, preferences, events)", () => {
  it("cascades from the client row, private entries included", async () => {
    await as(db, SUPER, async (s) => {
      const tables = ["quick_logs", "journal_entries", "hub_preferences", "milestones", "hub_notes", "recaps", "recap_shares", "analytics_events"];
      const before = await Promise.all(tables.map((t) => s.count(`public.${t}`, `client_id = '${F.clientA1}'`)));
      expect(before[0] + before[1]).toBeGreaterThan(1); // there is something to remove, a private entry among it
      await s.query(`delete from public.clients where id = $1`, [F.clientA1]);
      for (const t of tables) expect(await s.count(`public.${t}`, `client_id = '${F.clientA1}'`), t).toBe(0);
    });
  });
});
