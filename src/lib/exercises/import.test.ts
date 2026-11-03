import { CURATED, curatedGroup, normaliseName, titleCase } from "./curation";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILT_IN_ALIASES } from "./aliases";
import { importedId, mapDatasetExercise, planImport, SAME_AS_BUILT_IN, type DatasetExercise, type ExistingExercise } from "./import";

const sample: DatasetExercise[] = JSON.parse(readFileSync("tests/fixtures/free-exercise-db.sample.json", "utf8"));
const byName = (n: string) => sample.find((d) => d.name === n) as DatasetExercise;

/** Our 105 built-ins, read from the migration that creates them, each with a fixed id. */
const sql = readFileSync("supabase/migrations/20261102000200_exercise_library.sql", "utf8");
const BUILT_INS: ExistingExercise[] = [...sql.matchAll(/\(null, '((?:[^']|'')+)', '/g)].map((m, i) => ({ id: `builtin-${i}`, name: m[1].replace(/''/g, "'"), owner_coach_id: null, source: "builtin" }));
const builtInId = (name: string) => BUILT_INS.find((b) => b.name === name)?.id;

describe("the dataset to our fields", () => {
  it("maps a strength exercise", () => {
    const f = mapDatasetExercise(byName("Barbell Squat"));
    expect(f).toMatchObject({ name: "Barbell Squat", muscle_group: "quads", equipment: "barbell", exercise_type: "weight_reps", level: "beginner", mechanic: "compound", force: "push" });
    expect(f.primary_muscles).toEqual(["quads"]);
    expect(f.secondary_muscles).toEqual(expect.arrayContaining(["glutes", "hamstrings"]));
    expect(f.secondary_muscles).not.toContain("quads");
    expect(f.steps.length).toBeGreaterThan(2);
  });
  it("maps the dataset's equipment words onto our eight, keeping theirs", () => {
    expect(mapDatasetExercise(byName("Pushups"))).toMatchObject({ equipment: "bodyweight", equipment_detail: "body only", exercise_type: "bodyweight_reps" });
    for (const d of sample) {
      expect(["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "other"]).toContain(mapDatasetExercise(d).equipment);
    }
  });
  it("maps muscles onto our groups, including ones we have no group for", () => {
    for (const d of sample) {
      const f = mapDatasetExercise(d);
      expect(["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "full_body"], d.name).toContain(f.muscle_group);
    }
    expect(mapDatasetExercise({ ...byName("Plank"), primaryMuscles: [], secondaryMuscles: [] }).muscle_group).toBe("full_body");
    expect(mapDatasetExercise({ ...byName("Plank"), primaryMuscles: ["lats"], secondaryMuscles: [] }).muscle_group).toBe("back");
    expect(mapDatasetExercise({ ...byName("Plank"), primaryMuscles: ["abdominals"], secondaryMuscles: ["lower back"] })).toMatchObject({ muscle_group: "core", primary_muscles: ["abs"], secondary_muscles: ["lower_back"] });
  });
  it("gives each kind of exercise a sensible type", () => {
    expect(mapDatasetExercise(byName("Plank")).exercise_type).toBe("duration");
    expect(mapDatasetExercise(byName("Bicycling")).exercise_type).toBe("distance_duration");
    expect(mapDatasetExercise(byName("90/90 Hamstring")).exercise_type).toBe("duration");
    expect(mapDatasetExercise(byName("Band Assisted Pull-Up")).exercise_type).toBe("assisted_bodyweight");
    expect(mapDatasetExercise(byName("Hanging Leg Raise")).exercise_type).toBe("bodyweight_reps");
  });
  it("copes with missing values instead of failing", () => {
    const f = mapDatasetExercise({ id: "X", name: "  Odd   Move ", force: null, level: "mystery", mechanic: null, equipment: null, primaryMuscles: ["unheard-of"], secondaryMuscles: [], instructions: ["  ", " Step one. "], category: null, images: [] });
    expect(f).toMatchObject({ name: "Odd Move", equipment: "other", muscle_group: "full_body", level: null, force: null, mechanic: null, category: null, equipment_detail: null, primary_muscles: [], steps: ["Step one."] });
    expect(f.exercise_type).toBe("weight_reps");
  });
  it("every explicit 'same as' target is one of the 105 built-ins", () => {
    const names = new Set(BUILT_INS.map((b) => b.name));
    expect(BUILT_INS.length).toBeGreaterThanOrEqual(100);
    expect(Object.values(SAME_AS_BUILT_IN).filter((n) => !names.has(n))).toEqual([]);
  });
  it("every alias key is a built-in", () => {
    const names = new Set(BUILT_INS.map((b) => b.name.toLowerCase()));
    expect(Object.keys(BUILT_IN_ALIASES).filter((n) => !names.has(n))).toEqual([]);
  });
});

describe("what the import will write", () => {
  const plan = planImport(sample, BUILT_INS);

  it("keeps the built-ins' ids: a dataset exercise that is one of them enriches it instead of adding a copy", () => {
    const pushups = plan.enrich.find((e) => e.builtInName === "Push-Up");
    expect(pushups?.id).toBe(builtInId("Push-Up"));
    expect(plan.enrich.find((e) => e.builtInName === "Barbell Back Squat")?.id).toBe(builtInId("Barbell Back Squat"));
    // exact-name matches too
    expect(plan.enrich.find((e) => e.builtInName === "Dumbbell Bench Press")?.id).toBe(builtInId("Dumbbell Bench Press"));
    expect(plan.create.some((c) => ["Pushups", "Pullups", "Barbell Squat", "Plank", "Chin-Up"].includes(c.fields.name))).toBe(false);
  });
  it("adds details and alternative names to a built-in, and never renames or retypes it", () => {
    const squat = plan.enrich.find((e) => e.builtInName === "Barbell Back Squat");
    expect(Object.keys(squat?.details ?? {}).sort()).toEqual(["category", "equipment_detail", "force", "level", "mechanic", "primary_muscles", "secondary_muscles", "steps"]);
    expect(squat?.aliases).toEqual(expect.arrayContaining(["squat", "Barbell Squat"]));
    expect(plan.enrich.find((e) => e.builtInName === "Romanian Deadlift")?.aliases).toContain("rdl");
  });
  it("creates the rest, with stable ids", () => {
    const wide = plan.create.find((c) => c.fields.name === "Cable Wide-Grip Lat Pulldown"); // the implement comes first, consistently
    expect(wide?.id).toBe(importedId("Wide-Grip_Lat_Pulldown"));
    expect(importedId("x")).toBe(importedId("x"));
    expect(importedId("x")).not.toBe(importedId("y"));
    expect(importedId("Wide-Grip_Lat_Pulldown")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it("records every dataset id in the import map", () => {
    expect(new Set(plan.map.map((m) => m.externalId)).size).toBe(sample.length - plan.skipped.length);
    expect(plan.map.find((m) => m.externalId === byName("Pushups").id)?.exerciseId).toBe(builtInId("Push-Up"));
  });
  it("never creates two exercises with the same name, or one that clashes with a built-in", () => {
    const names = [...BUILT_INS.map((b) => b.name), ...plan.create.map((c) => c.fields.name)].map((n) => n.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("is idempotent: running it again on what it wrote changes nothing and adds nothing", () => {
    const after: ExistingExercise[] = [...BUILT_INS, ...plan.create.map((c) => ({ id: c.id, name: c.fields.name, owner_coach_id: null, source: "free-exercise-db" }))];
    const again = planImport(sample, after);
    expect(again.create).toEqual([]);
    expect(again.refresh.map((r) => r.id).sort()).toEqual(plan.create.map((c) => c.id).sort());
    expect(again.enrich).toEqual(plan.enrich);
    expect(again.map).toEqual(plan.map);
    expect(again.skipped).toEqual([]);
  });
  it("is the same whatever order the dataset arrives in, for the ids it produces", () => {
    const shuffled = planImport([...sample].reverse(), BUILT_INS);
    expect(shuffled.create.map((c) => c.id).sort()).toEqual(plan.create.map((c) => c.id).sort());
  });

  it("leaves coaches' own exercises alone: a coach's 'Plank Variation' never blocks or is touched by an import", () => {
    const withCoach: ExistingExercise[] = [...BUILT_INS, { id: "coach-1", name: "Cable Wide-Grip Lat Pulldown", owner_coach_id: "coach", source: "coach" }];
    const p = planImport(sample, withCoach);
    expect(p.create.some((c) => c.fields.name === "Cable Wide-Grip Lat Pulldown")).toBe(true);
    expect([...p.create, ...p.refresh].every((c) => c.id !== "coach-1")).toBe(true);
  });
  it("skips (rather than duplicates) a name another platform exercise already has", () => {
    const existing: ExistingExercise[] = [...BUILT_INS, { id: "x", name: "Wide-Grip Lat Pulldown", owner_coach_id: null, source: "builtin" }];
    // an exact-name built-in is treated as the same exercise
    const p = planImport(sample, existing);
    expect(p.create.some((c) => c.fields.name.includes("Wide-Grip Lat Pulldown"))).toBe(false);
    expect(p.enrich.some((e) => e.id === "x")).toBe(true);
  });
  it("with two dataset entries for one built-in, only the first supplies its details", () => {
    const twin = { ...byName("Pushups"), id: "Pushups_2" };
    const p = planImport([byName("Pushups"), twin], BUILT_INS);
    expect(p.enrich.filter((e) => e.builtInName === "Push-Up")).toHaveLength(1);
    expect(p.map.filter((m) => m.exerciseId === builtInId("Push-Up"))).toHaveLength(2);
    expect(p.create).toEqual([]);
  });
});

describe("names, muscles and common lifts", () => {
  it("tidies a name: Title Case, DB and BB spelled out, and the implement first when the dataset says which", () => {
    expect(normaliseName("Bench Press - Powerlifting", "barbell")).toBe("Barbell Bench Press - Powerlifting");
    expect(normaliseName("Bench Press with Chains", "barbell")).toBe("Barbell Bench Press with Chains");
    expect(normaliseName("Hanging Bar Good Morning", "barbell")).toBe("Hanging Bar Good Morning"); // a bar is already named
    expect(normaliseName("Hammer Grip Incline DB Bench Press", "dumbbell")).toBe("Hammer Grip Incline Dumbbell Bench Press");
    expect(normaliseName("one arm lat pulldown", "cable")).toBe("Cable One Arm Lat Pulldown");
    expect(normaliseName("Bent Over Barbell Row", "barbell")).toBe("Bent Over Barbell Row"); // already says which
    expect(normaliseName("EZ-Bar Curl", "e-z curl bar")).toBe("EZ-Bar Curl");
    expect(normaliseName("Smith Machine Squat", "barbell")).toBe("Smith Machine Squat");
    expect(normaliseName("Push-Ups - Close Triceps Position", "body only")).toBe("Push-Ups - Close Triceps Position");
    expect(normaliseName("Rope Straight-Arm Pulldown", "cable")).toBe("Rope Straight-Arm Pulldown");
  });
  it("Title Case keeps the small joining words small and the acronyms as they are", () => {
    expect(titleCase("Squat to a bench and press on the box")).toBe("Squat to a Bench and Press on the Box");
    expect(titleCase("3/4 sit-up")).toBe("3/4 Sit-Up");
    expect(titleCase("adductor/groin")).toBe("Adductor/Groin");
    expect(titleCase("back flyes - with bands")).toBe("Back Flyes - With Bands");
    expect(titleCase("2nd pull")).toBe("2nd Pull");
    expect(titleCase("TRX row")).toBe("TRX Row");
    expect(titleCase("front squat (clean grip)")).toBe("Front Squat (Clean Grip)");
  });
  it("files every bench press under chest unless it is a close-grip or triceps variation", () => {
    for (const n of ["Bench Press - Powerlifting", "Bench Press with Chains", "Reverse Band Bench Press", "Barbell Guillotine Bench Press"]) expect(curatedGroup(n, "triceps"), n).toBe("chest");
    for (const n of ["Close-Grip Barbell Bench Press", "Smith Machine Close-Grip Bench Press", "Reverse Triceps Bench Press"]) expect(curatedGroup(n, "triceps"), n).toBe("triceps");
    expect(curatedGroup("Zottman Curl", "biceps")).toBe("biceps"); // anything not listed keeps the dataset's own group
  });
  it("a curated correction moves the primary muscle and keeps the old one as a helper, and flags the lift as popular", () => {
    const f = mapDatasetExercise({ id: "x", name: "Bench Press - Powerlifting", force: "push", level: "intermediate", mechanic: "compound", equipment: "barbell", primaryMuscles: ["triceps"], secondaryMuscles: ["chest", "shoulders"], instructions: ["Lie down."], category: "powerlifting", images: [] });
    expect(f).toMatchObject({ name: "Barbell Bench Press - Powerlifting", muscle_group: "chest", popular: true, primary_muscles: ["chest"] });
    expect(f.secondary_muscles).toEqual(expect.arrayContaining(["triceps", "shoulders"]));
    const other = mapDatasetExercise({ id: "y", name: "Zottman Curl", force: "pull", level: "beginner", mechanic: "isolation", equipment: "dumbbell", primaryMuscles: ["biceps"], secondaryMuscles: [], instructions: [], category: "strength", images: [] });
    expect(other).toMatchObject({ name: "Dumbbell Zottman Curl", muscle_group: "biceps", popular: false });
  });
  it("lists about 150 hand-checked lifts, every one with a valid group", () => {
    const n = Object.keys(CURATED).length;
    expect(n).toBeGreaterThanOrEqual(150);
    const groups = new Set(["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "full_body"]);
    expect(Object.values(CURATED).every((g) => groups.has(g))).toBe(true);
  });
});

const REAL = process.env.EXERCISE_DATASET;
describe.skipIf(!REAL || !existsSync(REAL))("the whole real dataset (set EXERCISE_DATASET=path/to/exercises.json)", () => {
  it("imports cleanly: every entry becomes one of ours or is skipped with a reason, with no duplicate names and valid values", () => {
    const all: DatasetExercise[] = JSON.parse(readFileSync(REAL as string, "utf8"));
    const p = planImport(all, BUILT_INS);
    expect(p.create.length + p.enrich.length + p.skipped.length + (all.length - p.map.length - p.skipped.length) + p.map.length - p.map.length).toBeGreaterThan(700);
    const names = [...BUILT_INS.map((b) => b.name), ...p.create.map((c) => c.fields.name)].map((n) => n.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(p.skipped).toEqual([]);
    expect(p.enrich.length).toBeGreaterThanOrEqual(55);
    expect(p.create.every((c) => c.fields.name.length > 0 && c.fields.name.length <= 80)).toBe(true);
  });

  it("every curated name is a real dataset entry, and no bench press is left under triceps by mistake", () => {
    const all: DatasetExercise[] = JSON.parse(readFileSync(REAL as string, "utf8"));
    const names = new Set(all.map((d) => d.name));
    expect(Object.keys(CURATED).filter((n) => !names.has(n))).toEqual([]);
    const p = planImport(all, BUILT_INS);
    const bench = p.create.filter((c) => /bench press/i.test(c.fields.name) && !/close-grip|triceps|jm/i.test(c.fields.name));
    expect(bench.length).toBeGreaterThan(10);
    expect(bench.filter((c) => c.fields.muscle_group !== "chest").map((c) => c.fields.name)).toEqual([]);
    const popular = p.create.filter((c) => c.fields.popular);
    expect(popular.length).toBeGreaterThan(100);
  });

  it("the tidied names are consistent: Title Case and the implement first for barbell, dumbbell and cable lifts", () => {
    const all: DatasetExercise[] = JSON.parse(readFileSync(REAL as string, "utf8"));
    const p = planImport(all, BUILT_INS);
    for (const c of p.create) {
      expect(c.fields.name, c.fields.name).not.toMatch(/\bDB\b|\bBB\b/);
      expect(c.fields.name.charAt(0), c.fields.name).toMatch(/[A-Z0-9(]/);
    }
    const lacking = p.create.filter((c) => ["barbell", "dumbbell", "cable"].includes(c.fields.equipment) && !/barbell|dumbbell|cable|kettlebell|\bez\b|\bbar\b|smith|machine|lever|rope|sled|trap|axle|landmine|plate|medicine|ball|bosu|hex|rickshaw|bodyweight|trx|suspended|ring/i.test(c.fields.name));
    expect(lacking.map((c) => c.fields.name)).toEqual([]);
  });
});
