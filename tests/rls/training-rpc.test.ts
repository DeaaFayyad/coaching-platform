import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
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

const SU = { kind: "superuser" } as const;

/** A tree payload as the builder sends it. */
function tree(overrides: Record<string, unknown> = {}) {
  return {
    id: F.programA1,
    name: "Renamed in builder",
    description: "desc",
    schedule_weekdays: [0, 2, 4],
    weeks: [
      {
        id: F.weekA1,
        name: null,
        days: [
          {
            id: F.dayA1,
            name: "Upper",
            notes: "",
            exercises: [
              { id: F.peA1, exercise_id: F.exGlobal, sets: 4, reps: "6-8", target_load_kg: 80, target_rpe: 8, rest_seconds: 120, notes: "", superset_group: null },
              { id: randomUUID(), exercise_id: F.exA, sets: 3, reps: "12", target_load_kg: null, target_rpe: null, rest_seconds: null, notes: "slow", superset_group: null },
            ],
          },
        ],
      },
      { id: randomUUID(), name: "Week 2", days: [{ id: randomUUID(), name: "Lower", notes: "", exercises: [] }] },
    ],
    ...overrides,
  };
}

describe("clone_program (assign / duplicate)", () => {
  it("assigning a template creates the client's own deep copy and leaves the template untouched", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.query<{ id: string }>(`select public.clone_program($1, $2, $3, $4, null) as id`, [F.templateA, "A2 plan", F.clientA2, "2026-11-02"]);
      const newId = r.rows[0].id;
      const prog = (await s.query<Record<string, unknown>>(`select * from public.programs where id = $1`, [newId])).rows[0];
      expect(prog).toMatchObject({ client_id: F.clientA2, is_template: false, name: "A2 plan", source_program_id: F.templateA, status: "active" });

      // Tree copied with fresh ids.
      expect(await s.count("public.program_weeks", `program_id = '${newId}'`)).toBe(1);
      expect(await s.count("public.program_days", `program_id = '${newId}'`)).toBe(1);
      expect(await s.count("public.program_exercises", `program_id = '${newId}'`)).toBe(1);
      expect(await s.count("public.program_exercises", `program_id = '${newId}' and id = '${F.peTemplateA}'`)).toBe(0);
      expect(await s.count("public.program_exercises", `program_id = '${F.templateA}'`)).toBe(1);
    });
  });

  it("assigning again completes the client's previous active program (one active at a time)", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const first = (await s.query<{ id: string }>(`select public.clone_program($1, 'one', $2, '2026-11-02', null) as id`, [F.templateA, F.clientA2])).rows[0].id;
      const second = (await s.query<{ id: string }>(`select public.clone_program($1, 'two', $2, '2026-11-09', null) as id`, [F.templateA, F.clientA2])).rows[0].id;
      const rows = (await s.query<{ id: string; status: string }>(`select id, status from public.programs where client_id = $1 order by created_at`, [F.clientA2])).rows;
      expect(rows.find((r) => r.id === first)?.status).toBe("completed");
      expect(rows.find((r) => r.id === second)?.status).toBe("active");
    });
  });

  it("duplicating without a client yields a template", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const id = (await s.query<{ id: string }>(`select public.clone_program($1, 'Saved as template', null, null, null) as id`, [F.programA1])).rows[0].id;
      const row = (await s.query<Record<string, unknown>>(`select is_template, client_id, start_date from public.programs where id = $1`, [id])).rows[0];
      expect(row).toEqual({ is_template: true, client_id: null, start_date: null });
    });
  });

  it("refuses to assign to another coach's client", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(`select public.clone_program($1, 'x', $2, '2026-11-02', null)`, [F.templateA, F.clientB1]);
      expect(r.ok).toBe(false);
      expect(r.code).toBe("42501");
    });
  });

  it("refuses to clone another coach's program, and clients cannot clone at all", async () => {
    await as(db, actorFor("coachB"), async (s) => {
      const r = await s.attempt(`select public.clone_program($1, 'steal', null, null, null)`, [F.templateA]);
      expect(r.ok).toBe(false);
      expect(r.code).toBe("42501");
    });
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(`select public.clone_program($1, 'mine', null, null, null)`, [F.programA1]);
      expect(r.ok).toBe(false);
    });
  });

  it("anonymous callers cannot execute RPCs", async () => {
    await as(db, { kind: "anon" }, async (s) => {
      const r = await s.attempt(`select public.clone_program($1, 'x', null, null, null)`, [F.templateA]);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/permission denied/i);
    });
  });
});

describe("save_program_tree (builder save)", () => {
  it("upserts by id (stable ids), adds new rows, and updates program fields", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(tree())]);
      expect(r.ok, r.error).toBe(true);

      const prog = (await s.query<Record<string, unknown>>(`select name, schedule_weekdays from public.programs where id = $1`, [F.programA1])).rows[0];
      expect(prog).toMatchObject({ name: "Renamed in builder", schedule_weekdays: [0, 2, 4] });
      expect(await s.count("public.program_weeks", `program_id = '${F.programA1}'`)).toBe(2);
      expect(await s.count("public.program_exercises", `program_id = '${F.programA1}'`)).toBe(2);
      const kept = (await s.query<{ sets: number; reps: string }>(`select sets, reps from public.program_exercises where id = $1`, [F.peA1])).rows[0];
      expect(kept).toEqual({ sets: 4, reps: "6-8" }); // same row id, updated in place
    });
  });

  it("removing an exercise deletes it but keeps logged sets (link becomes null)", async () => {
    await as(db, SU, async (s) => {
      await s.query(`update public.workout_sets set program_exercise_id = $1 where id = $2`, [F.peA1, F.setA1]);
      await s.become(actorFor("coachA"));
      const payload = tree();
      (payload.weeks[0].days[0] as { exercises: unknown[] }).exercises = []; // remove everything
      const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(payload)]);
      expect(r.ok, r.error).toBe(true);
      await s.become(SU);
      expect(await s.count("public.program_exercises", `id = '${F.peA1}'`)).toBe(0);
      const set = (await s.query<{ program_exercise_id: string | null }>(`select program_exercise_id from public.workout_sets where id = $1`, [F.setA1])).rows[0];
      expect(set.program_exercise_id).toBeNull();
    });
  });

  it("reordering (swapping positions) works thanks to deferred uniqueness", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const second = randomUUID();
      const base = tree();
      (base.weeks[0].days[0] as { exercises: unknown[] }).exercises = [
        { id: F.peA1, exercise_id: F.exGlobal, sets: 3, reps: "8", target_load_kg: null, target_rpe: null, rest_seconds: null, notes: "", superset_group: null },
        { id: second, exercise_id: F.exA, sets: 3, reps: "8", target_load_kg: null, target_rpe: null, rest_seconds: null, notes: "", superset_group: null },
      ];
      expect((await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(base)])).ok).toBe(true);

      (base.weeks[0].days[0] as { exercises: unknown[] }).exercises.reverse();
      const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(base)]);
      expect(r.ok, r.error).toBe(true);
      const order = (await s.query<{ id: string }>(`select id from public.program_exercises where day_id = $1 order by position`, [F.dayA1])).rows.map((x) => x.id);
      expect(order).toEqual([second, F.peA1]);
    });
  });

  it("another coach, or a client, cannot save someone else's program", async () => {
    for (const who of ["coachB", "a1"] as const) {
      await as(db, actorFor(who), async (s) => {
        const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(tree())]);
        expect(r.ok).toBe(false);
        expect(r.code).toBe("42501");
      });
    }
    await as(db, SU, async (s) => {
      expect((await s.query<{ name: string }>(`select name from public.programs where id = $1`, [F.programA1])).rows[0].name).toBe("Program for A1");
    });
  });

  it("a payload cannot hijack rows that belong to another program", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const evil = tree();
      // Smuggle coach B's week id into coach A's tree.
      (evil.weeks[1] as { id: string }).id = F.weekB1;
      const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(evil)]);
      // Whether it errors or is ignored, coach B's data must be unchanged.
      await s.become(SU);
      const w = (await s.query<{ program_id: string }>(`select program_id from public.program_weeks where id = $1`, [F.weekB1])).rows[0];
      expect(w.program_id).toBe(F.programB1);
      expect(typeof r.ok).toBe("boolean");
    });
  });

  it("rejects another coach's custom exercise, and invalid week counts", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const withForeignExercise = tree();
      (withForeignExercise.weeks[0].days[0] as { exercises: { exercise_id: string }[] }).exercises[0].exercise_id = F.exB;
      const r1 = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(withForeignExercise)]);
      expect(r1.ok).toBe(false);
      expect(r1.error).toMatch(/unknown exercise/);

      const r2 = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(tree({ weeks: [] }))]);
      expect(r2.ok).toBe(false);
    });
  });

  it("is atomic: a failure part-way through changes nothing", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const bad = tree();
      (bad.weeks[0].days[0] as { exercises: { sets: number }[] }).exercises[1].sets = 99; // violates the 1..20 check
      const r = await s.attempt(`select public.save_program_tree($1::jsonb)`, [JSON.stringify(bad)]);
      expect(r.ok).toBe(false);
      const prog = (await s.query<{ name: string }>(`select name from public.programs where id = $1`, [F.programA1])).rows[0];
      expect(prog.name).toBe("Program for A1");
      expect(await s.count("public.program_weeks", `program_id = '${F.programA1}'`)).toBe(1);
    });
  });
});

describe("save_workout (finish a session)", () => {
  const sets = (extra: Record<string, unknown> = {}) => [
    { exercise_id: F.exGlobal, program_exercise_id: F.peA1, position: 0, set_number: 1, reps: 8, weight_kg: 100, rpe: 8, is_warmup: false, note: "", ...extra },
    { exercise_id: F.exGlobal, program_exercise_id: F.peA1, position: 0, set_number: 2, reps: 6, weight_kg: 105, rpe: 9, is_warmup: false, note: "" },
  ];
  const prs = [{ exercise_id: F.exGlobal, type: "max_weight", value: 105, previous_value: 60, is_baseline: false }];

  it("replaces the session's sets and PR rows atomically and records completion", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(`select public.save_workout($1, 'Felt great', $2::jsonb, $3::jsonb)`, [F.sessA1, JSON.stringify(sets()), JSON.stringify(prs)]);
      expect(r.ok, r.error).toBe(true);
      expect(await s.count("public.workout_sets", `session_id = '${F.sessA1}'`)).toBe(2);
      expect(await s.count("public.workout_sets", `id = '${F.setA1}'`)).toBe(0); // old set replaced
      const pr = (await s.query<{ value: string; previous_value: string; achieved_on: string }>(`select value, previous_value, achieved_on from public.personal_records where session_id = $1`, [F.sessA1])).rows;
      expect(pr).toHaveLength(1);
      expect(Number(pr[0].value)).toBe(105);
      const sess = (await s.query<{ notes: string; completed_at: string | null }>(`select notes, completed_at from public.workout_sessions where id = $1`, [F.sessA1])).rows[0];
      expect(sess.notes).toBe("Felt great");
      expect(sess.completed_at).not.toBeNull();
    });
  });

  it("an unknown program_exercise_id just becomes an unlinked set instead of failing the save", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.attempt(`select public.save_workout($1, '', $2::jsonb, '[]'::jsonb)`, [F.sessA1, JSON.stringify(sets({ program_exercise_id: randomUUID() }))]);
      expect(r.ok, r.error).toBe(true);
      expect(await s.count("public.workout_sets", `session_id = '${F.sessA1}' and program_exercise_id is null`)).toBeGreaterThan(0);
    });
  });

  it("only the owning client can save: the coach, another client and strangers cannot", async () => {
    for (const who of ["coachA", "a2", "b1", "stranger"] as const) {
      await as(db, actorFor(who), async (s) => {
        const r = await s.attempt(`select public.save_workout($1, 'x', $2::jsonb, '[]'::jsonb)`, [F.sessA1, JSON.stringify(sets())]);
        expect(r.ok, `${who} should be refused`).toBe(false);
        expect(r.code).toBe("42501");
      });
    }
    await as(db, SU, async (s) => {
      expect(await s.count("public.workout_sets", `id = '${F.setA1}'`)).toBe(1); // untouched
    });
  });

  it("rejects absurd payloads and rolls back", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const tooMany = Array.from({ length: 501 }, (_, i) => ({ exercise_id: F.exGlobal, position: 0, set_number: (i % 99) + 1, reps: 1, weight_kg: 1 }));
      expect((await s.attempt(`select public.save_workout($1, '', $2::jsonb, '[]'::jsonb)`, [F.sessA1, JSON.stringify(tooMany)])).ok).toBe(false);
      const bad = [{ exercise_id: F.exGlobal, position: 0, set_number: 1, reps: 5, weight_kg: 99999 }];
      expect((await s.attempt(`select public.save_workout($1, '', $2::jsonb, '[]'::jsonb)`, [F.sessA1, JSON.stringify(bad)])).ok).toBe(false);
      expect(await s.count("public.workout_sets", `id = '${F.setA1}'`)).toBe(1); // original set survived
    });
  });
});

describe("hub_training", () => {
  type Out = { sessions: { date: string; kg: number; sets: number }[]; lifts: { exercise_id: string; date: string; e1rm: number; top: number }[] };
  const call = async (s: { query: <T>(sql: string, p?: unknown[]) => Promise<{ rows: T[] }> }, clientId: string, since = "2000-01-01") => (await s.query<{ h: Out }>(`select public.hub_training($1::uuid, $2::date) as h`, [clientId, since])).rows[0].h;

  async function seedSession(s: { query: (sql: string, p?: unknown[]) => Promise<unknown> }, clientId: string) {
    const ex = (await (s as unknown as { query: <T>(sql: string) => Promise<{ rows: T[] }> }).query<{ id: string }>(`select id from public.exercises where owner_coach_id is null limit 1`)).rows[0].id;
    await s.query(`insert into public.workout_sessions (id, client_id, title, performed_on, started_at, completed_at) values ('00000000-0000-4000-8000-0000000000b1', $1, 'T', '2025-03-03', now(), now())`, [clientId]);
    await s.query(
      `insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg, is_warmup) values
         ('00000000-0000-4000-8000-0000000000b1', $1, $2, 0, 1, 10, 20, true),
         ('00000000-0000-4000-8000-0000000000b1', $1, $2, 0, 2, 5, 60, false),
         ('00000000-0000-4000-8000-0000000000b1', $1, $2, 0, 3, 3, 70, false),
         ('00000000-0000-4000-8000-0000000000b1', $1, $2, 0, 4, 20, 10, false)`,
      [clientId, ex],
    );
    return ex;
  }

  it("adds up volume for working sets only, and takes the best estimated 1RM per exercise per day", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      const ex = await seedSession(s, F.clientA1);
      await s.become(actorFor("coachA"));
      const h = await call(s, F.clientA1);
      expect(h.sessions.filter((x) => x.date === "2025-03-03")).toEqual([{ date: "2025-03-03", kg: 60 * 5 + 70 * 3 + 10 * 20, sets: 3 }]); // the warm-up is excluded
      const mine = h.lifts.filter((l) => l.date === "2025-03-03");
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ exercise_id: ex, top: 70 });
      expect(Number(mine[0].e1rm)).toBe(77); // 70 x (1 + 3/30); the 20-rep set is outside 1-12 reps and is skipped
    });
  });

  it("a coach gets their own client's numbers, a client their own, and nobody else gets anything", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await seedSession(s, F.clientA1);
      for (const [who, expected] of [["coachA", 1], ["a1", 1], ["a2", 0], ["coachB", 0], ["b1", 0], ["stranger", 0]] as const) {
        await s.become(actorFor(who));
        expect((await call(s, F.clientA1)).sessions.filter((x) => x.date === "2025-03-03"), who).toHaveLength(expected);
      }
    });
  });

  it("ignores sessions that were never finished and honours the start date; closed to anonymous visitors", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await seedSession(s, F.clientA1);
      await s.query(`insert into public.workout_sessions (client_id, title, performed_on, started_at) values ($1, 'Unfinished', '2025-03-04', now())`, [F.clientA1]);
      await s.become(actorFor("a1"));
      expect((await call(s, F.clientA1)).sessions.filter((x) => x.date >= "2025-03-03" && x.date <= "2025-03-04")).toHaveLength(1); // the unfinished one is left out
      expect((await call(s, F.clientA1, "2025-03-04")).sessions.filter((x) => x.date < "2026-01-01")).toEqual([]);
    });
    await as(db, { kind: "anon" }, async (s) => expect((await s.attempt(`select public.hub_training($1::uuid, '2000-01-01'::date)`, [F.clientA1])).ok).toBe(false));
  });
});
