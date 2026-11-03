import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planImport, type DatasetExercise, type ExistingExercise } from "../../src/lib/exercises/import";
import { applyImportPlan } from "../../src/lib/exercises/import-sql";
import { F, actorFor, seedFixtures } from "./fixtures";
import { as, createTestDb } from "./harness";

const sample: DatasetExercise[] = JSON.parse(readFileSync("tests/fixtures/free-exercise-db.sample.json", "utf8"));
let db: PGlite;
const q = (sql: string, params?: unknown[]) => db.query(sql, params as unknown[] | undefined);
const rows = async <T,>(sql: string, params?: unknown[]) => (await db.query<T>(sql, params as unknown[] | undefined)).rows;

/** What the import reads and plans from, exactly as the script does. */
async function planFromDb() {
  const existing = await rows<ExistingExercise>(`select id, name, owner_coach_id, source from public.exercises where owner_coach_id is null`);
  return planImport(sample, existing);
}

/** A stable fingerprint of the whole platform library, to prove a re-run changes nothing. */
const fingerprint = async () => (await rows<{ h: string }>(`select md5(string_agg(e::text, '|' order by e.id)) as h from public.exercises e where owner_coach_id is null`))[0].h;

let before: { id: string; name: string; muscle_group: string; equipment: string; exercise_type: string }[];
let squatId: string;

beforeAll(async () => {
  db = await createTestDb();
  await seedFixtures(db);
  before = await rows(`select id, name, muscle_group::text, equipment::text, exercise_type::text from public.exercises where owner_coach_id is null and source = 'builtin' order by id`);
  squatId = before.find((b) => b.name === "Barbell Back Squat")!.id;
  // A client has already squatted and set a record: history that must survive the import untouched.
  await q(`insert into public.workout_sets (session_id, client_id, exercise_id, position, set_number, reps, weight_kg) values ($1, $2, $3, 1, 1, 5, 100)`, [F.sessA1, F.clientA1, squatId]);
  await q(`insert into public.personal_records (client_id, session_id, exercise_id, type, value, is_baseline, achieved_on) values ($1, $2, $3, 'max_weight', 100, false, current_date)`, [F.clientA1, F.sessA1, squatId]);
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe("importing the open exercise library", () => {
  it("the shipped 105 are there before we start", () => {
    expect(before.length).toBeGreaterThanOrEqual(105);
  });

  it("adds the new exercises and enriches the built-ins, without changing a built-in's id, name, muscle group, equipment or type", async () => {
    const plan = await planFromDb();
    expect(plan.create.length).toBeGreaterThan(10);
    const counts = await applyImportPlan(q, plan);
    expect(counts.created).toBe(plan.create.length);

    const after = await rows<(typeof before)[number]>(`select id, name, muscle_group::text, equipment::text, exercise_type::text from public.exercises where owner_coach_id is null and source = 'builtin' order by id`);
    expect(after).toEqual(before);
    const total = (await rows<{ n: number }>(`select count(*)::int as n from public.exercises where source = 'free-exercise-db'`))[0].n;
    expect(total).toBe(plan.create.length);
  });

  it("gives the built-ins their steps, details and everyday names", async () => {
    const [squat] = await rows<{ steps: string[]; level: string | null; primary_muscles: string[]; aliases: string[]; license: string | null; source: string }>(`select steps, level, primary_muscles, aliases, license, source from public.exercises where id = $1`, [squatId]);
    expect(squat.steps.length).toBeGreaterThan(2);
    expect(squat.primary_muscles).toEqual(["quads"]);
    expect(squat.aliases).toEqual(expect.arrayContaining(["squat", "back squat"]));
    expect(squat.license).toMatch(/Unlicense/);
    expect(squat.source).toBe("builtin");
    // a built-in the dataset has nothing for still gets its alternative names
    const [rdl] = await rows<{ aliases: string[] }>(`select aliases from public.exercises where name = 'Romanian Deadlift'`);
    expect(rdl.aliases).toContain("rdl");
    const [bench] = await rows<{ aliases: string[] }>(`select aliases from public.exercises where name = 'Barbell Bench Press'`);
    expect(bench.aliases).toEqual(expect.arrayContaining(["bench", "flat bench"]));
  });

  it("stores where each imported exercise came from, and links every dataset id", async () => {
    const [x] = await rows<{ source: string; license: string; external_id: string; exercise_type: string; steps: string[] }>(`select source, license, external_id, exercise_type::text, steps from public.exercises where external_id = 'Wide-Grip_Lat_Pulldown'`);
    expect(x).toMatchObject({ source: "free-exercise-db", external_id: "Wide-Grip_Lat_Pulldown", exercise_type: "weight_reps" });
    expect(x.license).toMatch(/Unlicense/);
    expect(x.steps.length).toBeGreaterThan(0);
    const mapped = (await rows<{ n: number }>(`select count(*)::int as n from public.exercise_import_map where source = 'free-exercise-db'`))[0].n;
    expect(mapped).toBe(sample.length + 1); // + the fixture's own row
    // Pushups in the dataset IS our Push-Up.
    const [m] = await rows<{ name: string }>(`select e.name from public.exercise_import_map m join public.exercises e on e.id = m.exercise_id where m.external_id = 'Pushups'`);
    expect(m.name).toBe("Push-Up");
  });

  it("keeps existing history: the sets and records on a built-in still point at it", async () => {
    expect((await rows<{ n: number }>(`select count(*)::int as n from public.workout_sets where exercise_id = $1`, [squatId]))[0].n).toBe(1);
    expect((await rows<{ value: string }>(`select value::text from public.personal_records where exercise_id = $1`, [squatId]))[0].value).toBe("100.00");
  });

  it("is idempotent: running it again changes nothing at all", async () => {
    const first = await fingerprint();
    const again = await planFromDb();
    expect(again.create).toEqual([]);
    await applyImportPlan(q, again);
    await applyImportPlan(q, await planFromDb());
    expect(await fingerprint()).toBe(first);
    expect((await rows<{ n: number }>(`select count(*)::int as n from public.exercise_import_map`))[0].n).toBe(sample.length + 1); // + the fixture's own row
  });

  it("never touches a coach's own exercise, even one with the same name as an imported one", async () => {
    await q(`insert into public.exercises (owner_coach_id, name, muscle_group, equipment, instructions) values ($1, 'Wide-Grip Lat Pulldown', 'back', 'cable', 'my cue')`, [F.coachA]);
    await applyImportPlan(q, await planFromDb());
    const [mine] = await rows<{ source: string; instructions: string; steps: string[]; external_id: string | null }>(`select source, instructions, steps, external_id from public.exercises where owner_coach_id = $1 and name = 'Wide-Grip Lat Pulldown'`, [F.coachA]);
    expect(mine).toEqual({ source: "coach", instructions: "my cue", steps: [], external_id: null });
    expect((await rows<{ n: number }>(`select count(*)::int as n from public.exercises where name in ('Wide-Grip Lat Pulldown', 'Cable Wide-Grip Lat Pulldown')`))[0].n).toBe(2); // theirs, and the imported one (named with its implement first)
  });

  it("is readable by coaches and clients, and by nobody without a profile", async () => {
    await as(db, actorFor("coachA"), async (s) => expect(await s.count("public.exercises", `source = 'free-exercise-db'`)).toBeGreaterThan(10));
    await as(db, actorFor("a1"), async (s) => expect(await s.count("public.exercises", `source = 'free-exercise-db'`)).toBeGreaterThan(10));
    await as(db, actorFor("stranger"), async (s) => expect(await s.count("public.exercises", `source = 'free-exercise-db'`)).toBe(0));
    await as(db, actorFor("anon"), async (s) => expect(await s.count("public.exercises", `source = 'free-exercise-db'`)).toBe(0));
  });

  it("a coach cannot pose as the platform's library, nor change what an import wrote", async () => {
    await as(db, actorFor("coachA"), async (s) => {
      // The insert is accepted but forced to be the coach's own: source, licence and external id cannot be claimed.
      await s.query(`insert into public.exercises (owner_coach_id, name, muscle_group, source, license, external_id) values ('${F.coachA}', 'Sneaky', 'chest', 'free-exercise-db', 'Unlicense', 'Fake_Id')`);
      expect((await s.query<{ source: string; license: string | null; external_id: string | null }>(`select source, license, external_id from public.exercises where name = 'Sneaky'`)).rows[0]).toEqual({ source: "coach", license: null, external_id: null });
      expect((await s.attempt(`update public.exercises set steps = array['x'] where external_id = 'Wide-Grip_Lat_Pulldown'`)).affected).toBe(0);
      expect((await s.attempt(`delete from public.exercises where source = 'free-exercise-db'`)).affected).toBe(0);
    });
  });

  it("every imported exercise satisfies the schema's own checks (muscles, steps, images)", async () => {
    const bad = await rows<{ n: number }>(`select count(*)::int as n from public.exercises where source = 'free-exercise-db' and (cardinality(images) > 6 or cardinality(steps) > 40 or char_length(name) > 80)`);
    expect(bad[0].n).toBe(0);
  });
});
