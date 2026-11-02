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

const entry = async (s: Awaited<Parameters<typeof as>[2]> extends never ? never : { query: <T>(sql: string, p?: unknown[]) => Promise<{ rows: T[] }> }) =>
  (await s.query<Record<string, unknown>>(`select * from public.food_log_entries where id = $1`, [F.entryA1])).rows[0];

describe("diary review trail", () => {
  it("a coach's correction keeps the client's original values once and marks the entry coach-edited", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.food_log_entries set quantity = 40, kcal = 152 where id = $1`, [F.entryA1]);
      const first = await entry(s);
      expect(first.coach_edited).toBe(true);
      expect(first.edited_by).toBe(F.coachA);
      expect(first.original_values).toMatchObject({ name: "Rolled oats", kcal: 303, protein_g: 10.4 });
      expect(Number(first.kcal)).toBe(152);

      // A second correction must not overwrite the originals.
      await s.query(`update public.food_log_entries set kcal = 150 where id = $1`, [F.entryA1]);
      const second = await entry(s);
      expect(second.original_values).toEqual(first.original_values);
    });
  });

  it("flagging alone is not an edit", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.food_log_entries set flagged = true, flag_reason = 'Looks too high' where id = $1`, [F.entryA1]);
      const e = await entry(s);
      expect(e.flagged).toBe(true);
      expect(e.coach_edited).toBe(false);
      expect(e.original_values).toBeNull();
    });
  });

  it("the client sees the coach's correction and flag, but cannot clear it", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.query(`update public.food_log_entries set flagged = true, flag_reason = 'Check portion' where id = $1`, [F.entryA1]);
      await s.become(actorFor("a1"));
      const e = await entry(s);
      expect(e.flag_reason).toBe("Check portion");
      const clear = await s.attempt(`update public.food_log_entries set flagged = false, flag_reason = null where id = $1`, [F.entryA1]);
      expect(clear.ok).toBe(false);
      expect(clear.code).toBe("42501");
    });
  });
});

describe("foods: authorship and verification", () => {
  it("source is set by the database from who created the food, whatever the client sends", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.query<{ source: string }>(
        `insert into public.foods (owner_coach_id, created_by, name, kcal, source) values ($1, $2, 'Spoofed', 100, 'coach') returning source`,
        [F.coachA, F.a1],
      );
      expect(r.rows[0].source).toBe("client");
    });
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.query<{ source: string }>(
        `insert into public.foods (owner_coach_id, created_by, name, kcal, source) values ($1, $1, 'Coach food', 100, 'client') returning source`,
        [F.coachA],
      );
      expect(r.rows[0].source).toBe("coach");
    });
  });

  it("a client's food becomes visible to the coach's other clients only once the coach verifies it", async () => {
    await as(db, { kind: "superuser" }, async (s) => {
      await s.become(actorFor("a2"));
      expect(await s.count("public.foods", `id = '${F.foodA1}'`)).toBe(0);
      await s.become(actorFor("coachA"));
      await s.query(`update public.foods set verified = true where id = $1`, [F.foodA1]);
      await s.become(actorFor("a2"));
      expect(await s.count("public.foods", `id = '${F.foodA1}'`)).toBe(1);
      await s.become(actorFor("b1"));
      expect(await s.count("public.foods", `id = '${F.foodA1}'`)).toBe(0); // never leaks across coaches
    });
  });
});

const day = (id: string, name: string, dayType: string | null = "training") => ({ id, name, day_type: dayType, meals: [{ id: randomUUID(), name: "Breakfast", items: [] }] });

describe("clone_meal_plan", () => {
  it("assigns a template to a client as their own copy and completes the previous plan", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const first = (await s.query<{ id: string }>(`select public.clone_meal_plan($1, 'A2 plan', $2) as id`, [F.planTemplateA, F.clientA2])).rows[0].id;
      const second = (await s.query<{ id: string }>(`select public.clone_meal_plan($1, 'A2 plan v2', $2) as id`, [F.planTemplateA, F.clientA2])).rows[0].id;
      const rows = (await s.query<{ id: string; status: string; is_template: boolean }>(`select id, status, is_template from public.meal_plans where client_id = $1`, [F.clientA2])).rows;
      expect(rows.find((r) => r.id === first)).toMatchObject({ status: "completed", is_template: false });
      expect(rows.find((r) => r.id === second)).toMatchObject({ status: "active" });
      expect(await s.count("public.meal_plan_days", `plan_id = '${second}'`)).toBe(1);
      expect(await s.count("public.meal_plan_days", `plan_id = '${F.planTemplateA}'`)).toBe(1); // template untouched
    });
  });

  it("refuses other coaches' plans and clients, and clients cannot clone", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const r = await s.attempt(`select public.clone_meal_plan($1, 'x', $2)`, [F.planTemplateA, F.clientB1]);
      expect(r.ok).toBe(false);
      expect(r.code).toBe("42501");
    });
    await as(db, actorFor("coachB"), async (s) => {
      expect((await s.attempt(`select public.clone_meal_plan($1, 'x', null)`, [F.planTemplateA])).ok).toBe(false);
    });
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(`select public.clone_meal_plan($1, 'x', null)`, [F.planA1])).ok).toBe(false);
    });
    await as(db, { kind: "anon" }, async (s) => {
      const r = await s.attempt(`select public.clone_meal_plan($1, 'x', null)`, [F.planTemplateA]);
      expect(r.error).toMatch(/permission denied/i);
    });
  });
});

describe("save_meal_plan", () => {
  it("upserts days by id, reorders, and deletes days missing from the payload", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const newDay = randomUUID();
      const payload = { id: F.planA1, name: "Renamed plan", notes: "n", days: [day(newDay, "Rest day", "rest"), day(F.planDayA1, "Training day")] };
      const r = await s.attempt(`select public.save_meal_plan($1::jsonb)`, [JSON.stringify(payload)]);
      expect(r.ok, r.error).toBe(true);
      const days = (await s.query<{ id: string; position: number }>(`select id, position from public.meal_plan_days where plan_id = $1 order by position`, [F.planA1])).rows;
      expect(days.map((d) => d.id)).toEqual([newDay, F.planDayA1]);

      const pruned = await s.attempt(`select public.save_meal_plan($1::jsonb)`, [JSON.stringify({ ...payload, days: [day(F.planDayA1, "Only day")] })]);
      expect(pruned.ok).toBe(true);
      expect(await s.count("public.meal_plan_days", `plan_id = '${F.planA1}'`)).toBe(1);
    });
  });

  it("is refused for another coach or a client, and cannot hijack another plan's day", async () => {
    for (const who of ["coachB", "a1"] as const) {
      await as(db, actorFor(who), async (s) => {
        const r = await s.attempt(`select public.save_meal_plan($1::jsonb)`, [JSON.stringify({ id: F.planA1, name: "x", days: [] })]);
        expect(r.ok, who).toBe(false);
        expect(r.code).toBe("42501");
      });
    }
    await as(db, actorFor("coachA"), async (s) => {
      // Coach A's own plan, but the payload reuses coach B's day id.
      await s.attempt(`select public.save_meal_plan($1::jsonb)`, [JSON.stringify({ id: F.planA1, name: "x", days: [day(F.planDayB1, "Stolen")] })]);
      await s.become({ kind: "superuser" });
      const d = (await s.query<{ plan_id: string; name: string }>(`select plan_id, name from public.meal_plan_days where id = $1`, [F.planDayB1])).rows[0];
      expect(d).toEqual({ plan_id: F.planB1, name: "Training day" });
    });
  });

  it("rejects plans with too many days and rolls back", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const days = Array.from({ length: 15 }, (_, i) => day(randomUUID(), `Day ${i}`));
      const r = await s.attempt(`select public.save_meal_plan($1::jsonb)`, [JSON.stringify({ id: F.planA1, name: "Too many", days })]);
      expect(r.ok).toBe(false);
      expect((await s.query<{ name: string }>(`select name from public.meal_plans where id = $1`, [F.planA1])).rows[0].name).toBe("Plan for A1");
    });
  });
});

describe("named portions", () => {
  const insertEntry = (portion: string, qty = 60) =>
    `insert into public.food_log_entries (client_id, log_date, meal, name, quantity, unit, kcal, protein_g, carbs_g, fat_g, ${portion ? "portion_label, portion_count," : ""} provider)
     values ('${F.clientA1}', '2026-11-01', 'snacks', 'Whey', ${qty}, 'g', 220, 50, 3, 1, ${portion} 'placeholder') returning *`;

  it("a client can log an amount as a count of a named portion, and their coach reads it", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.query<Record<string, unknown>>(insertEntry("'scoop', 2,"));
      expect(r.rows[0]).toMatchObject({ portion_label: "scoop" });
      expect(Number(r.rows[0].portion_count)).toBe(2);
      await s.become(actorFor("coachA"));
      const seen = await s.query<Record<string, unknown>>(`select portion_label, portion_count from public.food_log_entries where id = $1`, [r.rows[0].id]);
      expect(seen.rows[0]).toMatchObject({ portion_label: "scoop" });
    });
  });

  it("a name without a count, a count without a name, a zero count or an empty name is refused", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await s.attempt(insertEntry("'scoop', null,"))).ok).toBe(false);
      expect((await s.attempt(insertEntry("null, 2,"))).ok).toBe(false);
      expect((await s.attempt(insertEntry("'scoop', 0,"))).ok).toBe(false);
      expect((await s.attempt(insertEntry("'', 1,"))).ok).toBe(false);
    });
  });

  it("changing the amount alone (by the client or the coach) clears the portion, so '2 scoops' never sits beside a different weight", async () => {
    for (const who of ["a1", "coachA"] as const) {
      await as(db, actorFor("a1"), async (s) => {
        const r = await s.query<Record<string, unknown>>(insertEntry("'scoop', 2,"));
        await s.become(actorFor(who));
        await s.query(`update public.food_log_entries set quantity = 45 where id = $1`, [r.rows[0].id]);
        const after = (await s.query<Record<string, unknown>>(`select quantity, portion_label, portion_count from public.food_log_entries where id = $1`, [r.rows[0].id])).rows[0];
        expect(Number(after.quantity)).toBe(45);
        expect(after.portion_label).toBeNull();
        expect(after.portion_count).toBeNull();
      });
    }
  });

  it("changing the amount AND the portion together keeps the new portion", async () => {
    await as(db, actorFor("a1"), async (s) => {
      const r = await s.query<Record<string, unknown>>(insertEntry("'scoop', 2,"));
      await s.query(`update public.food_log_entries set quantity = 90, portion_label = 'scoop', portion_count = 3 where id = $1`, [r.rows[0].id]);
      const after = (await s.query<Record<string, unknown>>(`select portion_label, portion_count from public.food_log_entries where id = $1`, [r.rows[0].id])).rows[0];
      expect(after.portion_label).toBe("scoop");
      expect(Number(after.portion_count)).toBe(3);
    });
  });

  it("foods carry their portions to whoever can read them, and the column only takes a short array", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.query(`update public.foods set portions = '[{"label":"scoop","amount":30}]'::jsonb where id = $1`, [F.foodA]);
      expect((await s.attempt(`update public.foods set portions = '{"label":"scoop"}'::jsonb where id = $1`, [F.foodA])).ok).toBe(false);
      const tooMany = JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ label: `p${i}`, amount: 1 })));
      expect((await s.attempt(`update public.foods set portions = $1::jsonb where id = $2`, [tooMany, F.foodA])).ok).toBe(false);
      await s.become(actorFor("a1"));
      const seen = await s.query<{ portions: unknown }>(`select portions from public.foods where id = $1`, [F.foodA]);
      expect(seen.rows[0].portions).toEqual([{ label: "scoop", amount: 30 }]);
    });
  });
});

describe("nutrition_day_totals", () => {
  type Day = { client_id: string; log_date: string; entry_count: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  const totals = (ids: string[], from = "2026-11-01", to = "2026-11-01") => [`select public.nutrition_day_totals($1::uuid[], $2::date, $3::date) as t`, [ids, from, to]] as [string, unknown[]];
  const call = async (s: { query: <T>(sql: string, p?: unknown[]) => Promise<{ rows: T[] }> }, ids: string[], from?: string, to?: string) => (await s.query<{ t: Day[] }>(...totals(ids, from, to))).rows[0].t;

  it("adds each client's entries into one row per day", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      await s.become({ kind: "superuser" });
      await s.query(`insert into public.food_log_entries (client_id, log_date, meal, name, quantity, unit, kcal, protein_g, carbs_g, fat_g) values ($1, '2026-11-01', 'lunch', 'Extra', 100, 'g', 100, 10, 5, 2)`, [F.clientA1]);
      await s.become(actorFor("coachA"));
      const rows = await call(s, [F.clientA1]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ client_id: F.clientA1, log_date: "2026-11-01", entry_count: 2 });
      expect(Number(rows[0].kcal)).toBe(403); // 303 + 100
      expect(Number(rows[0].protein_g)).toBeCloseTo(20.4, 5);
    });
  });

  it("a coach gets totals for their own clients only, even if they ask for someone else's", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      const rows = await call(s, [F.clientA1, F.clientA2, F.clientB1]);
      expect(rows.map((r) => r.client_id).sort()).toEqual([F.clientA1, F.clientA2].sort());
    });
    await as(db, actorFor("coachB"), async (s) => expect((await call(s, [F.clientA1, F.clientB1])).map((r) => r.client_id)).toEqual([F.clientB1]));
  });

  it("a client gets their own totals and nothing for anyone else", async () => {
    await as(db, actorFor("a1"), async (s) => {
      expect((await call(s, [F.clientA1, F.clientA2])).map((r) => r.client_id)).toEqual([F.clientA1]);
    });
    await as(db, actorFor("stranger"), async (s) => expect(await call(s, [F.clientA1])).toEqual([]));
  });

  it("only counts the days asked for, returns an empty list rather than null, and is closed to anonymous visitors", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      expect(await call(s, [F.clientA1], "2026-10-01", "2026-10-31")).toEqual([]);
      expect(await call(s, [], "2026-11-01", "2026-11-01")).toEqual([]);
    });
    await as(db, { kind: "anon" }, async (s) => {
      const r = await s.attempt(...totals([F.clientA1]));
      expect(r.ok).toBe(false);
    });
  });
});
