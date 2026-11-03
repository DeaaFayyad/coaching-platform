import { createHash } from "node:crypto";
import { builtInAliasesFor } from "./aliases";
import { curatedGroup, isCurated, normaliseName } from "./curation";
import { normalise } from "./search";
import { guessExerciseType, type ExerciseType } from "@/lib/training/exercise-types";

/**
 * Turning the open exercise dataset (yuhonas/free-exercise-db, Unlicense) into our exercises. Everything here is pure: it takes
 * the dataset and what is already in the database and says exactly what to write, so the whole plan is tested, and running the
 * import twice changes nothing (docs/exercise-data.md, D-153).
 */

export const SOURCE = "free-exercise-db";
export const LICENSE = "Unlicense (public domain dedication); see docs/exercise-data.md";
/** The dataset is read at this commit, so what we import is exactly what was reviewed. */
export const DATASET_REF = "f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5";
export const DATASET_URL = (ref = DATASET_REF) => `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${ref}/dist/exercises.json`;
export const IMAGE_URL = (path: string, ref = DATASET_REF) => `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${ref}/exercises/${path}`;

export interface DatasetExercise {
  id: string;
  name: string;
  force: string | null;
  level: string | null;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string | null;
  images: string[];
}

/** Their muscle names to the finer list we store (for the heat map and filters). */
const FINE_MUSCLE: Record<string, string> = {
  quadriceps: "quads", hamstrings: "hamstrings", glutes: "glutes", calves: "calves", chest: "chest", lats: "lats", "middle back": "mid_back", "lower back": "lower_back",
  traps: "traps", shoulders: "shoulders", biceps: "biceps", triceps: "triceps", forearms: "forearms", abdominals: "abs", adductors: "adductors", abductors: "abductors", neck: "neck",
};

/** Their muscle names to our twelve broad groups (the ones programs and the library are organised by). */
const MUSCLE_GROUP: Record<string, string> = {
  quadriceps: "quads", hamstrings: "hamstrings", glutes: "glutes", calves: "calves", chest: "chest", lats: "back", "middle back": "back", "lower back": "back", traps: "shoulders",
  shoulders: "shoulders", biceps: "biceps", triceps: "triceps", forearms: "forearms", abdominals: "core", adductors: "glutes", abductors: "glutes", neck: "shoulders",
};

/** Their equipment words to our eight (the original wording is kept alongside, in `equipment_detail`). */
const EQUIPMENT: Record<string, string> = {
  barbell: "barbell", dumbbell: "dumbbell", cable: "cable", machine: "machine", "body only": "bodyweight", kettlebells: "kettlebell", bands: "band", "e-z curl bar": "barbell",
};

/**
 * Dataset exercises that ARE one of our 105 built-ins under another name. Matching by exact name catches 36 of them; these are the
 * rest, checked by hand. The built-in keeps its id (so programs, sessions and records are untouched) and gains the dataset's steps
 * and details; the dataset's own name becomes one of its alternative names.
 */
export const SAME_AS_BUILT_IN: Record<string, string> = {
  "Barbell Bench Press - Medium Grip": "Barbell Bench Press",
  "Barbell Incline Bench Press - Medium Grip": "Incline Barbell Bench Press",
  "Close-Grip Barbell Bench Press": "Close-Grip Bench Press",
  "Barbell Deadlift": "Conventional Deadlift",
  "Bent Over Barbell Row": "Barbell Row",
  "T-Bar Row with Handle": "T-Bar Row",
  "Dumbbell Bicep Curl": "Dumbbell Curl",
  "Barbell Squat": "Barbell Back Squat",
  "Front Barbell Squat": "Barbell Front Squat",
  "Standing Military Press": "Barbell Overhead Press",
  "Dumbbell Shoulder Press": "Seated Dumbbell Shoulder Press",
  "Arnold Dumbbell Press": "Arnold Press",
  "Side Lateral Raise": "Dumbbell Lateral Raise",
  "Reverse Flyes": "Rear Delt Fly",
  Butterfly: "Pec Deck",
  "Machine Shoulder (Military) Press": "Machine Shoulder Press",
  "EZ-Bar Skullcrusher": "Skull Crusher",
  "Farmer's Walk": "Farmer's Carry",
  "Ab Roller": "Ab Wheel Rollout",
  Pushups: "Push-Up",
  Pullups: "Pull-Up",
  "Dumbbell Flyes": "Dumbbell Fly",
  "Hammer Curls": "Hammer Curl",
  "Seated Cable Rows": "Seated Cable Row",
  "Dumbbell Step Ups": "Dumbbell Step-Up",
  "Leg Extensions": "Leg Extension",
  "Lying Leg Curls": "Lying Leg Curl",
  "Standing Calf Raises": "Standing Calf Raise",
  "Bench Dips": "Bench Dip",
  "Rack Pulls": "Rack Pull",
};

const compact = (s: string) => normalise(s).replace(/ /g, "");

/** The id an imported exercise always gets, so a re-run (or another database) lands on the same rows. */
export function importedId(externalId: string): string {
  const h = createHash("sha1").update(`${SOURCE}:${externalId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface ExerciseFields {
  name: string;
  /** A common, hand-checked lift: ranks first in search. */
  popular: boolean;
  muscle_group: string;
  equipment: string;
  exercise_type: ExerciseType;
  level: string | null;
  category: string | null;
  force: string | null;
  mechanic: string | null;
  primary_muscles: string[];
  secondary_muscles: string[];
  equipment_detail: string | null;
  steps: string[];
}

const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** The finer muscle that goes first when a curated correction moves an exercise to another group. */
const FINE_FOR_GROUP: Record<string, string> = { chest: "chest", back: "lats", shoulders: "shoulders", biceps: "biceps", triceps: "triceps", forearms: "forearms", quads: "quads", hamstrings: "hamstrings", glutes: "glutes", calves: "calves", core: "abs" };

/** Their entry to our fields. Unknown or missing values fall back to something safe, never to an error. */
export function mapDatasetExercise(d: DatasetExercise): ExerciseFields {
  let primary = uniq(d.primaryMuscles.map((m) => FINE_MUSCLE[m]).filter((m): m is string => Boolean(m)));
  let secondary = uniq(d.secondaryMuscles.map((m) => FINE_MUSCLE[m]).filter((m): m is string => Boolean(m))).filter((m) => !primary.includes(m));
  const datasetGroup = d.primaryMuscles.map((m) => MUSCLE_GROUP[m]).find(Boolean) ?? "full_body";
  // The dataset's own primary muscle first; a hand-checked correction (a bench press filed under triceps) wins where there is one.
  const group = curatedGroup(clean(d.name), datasetGroup);
  const fine = FINE_FOR_GROUP[group];
  if (group !== datasetGroup && fine) {
    secondary = uniq([...primary, ...secondary]).filter((m) => m !== fine);
    primary = [fine];
  }
  const equipment = EQUIPMENT[(d.equipment ?? "").toLowerCase()] ?? "other";
  const oneOf = (v: string | null, allowed: string[]) => (v && allowed.includes(v) ? v : null);
  return {
    name: normaliseName(d.name, d.equipment),
    popular: isCurated(clean(d.name)),
    muscle_group: group,
    equipment,
    exercise_type: guessExerciseType({ name: d.name, equipment: d.equipment, category: d.category }),
    level: oneOf(d.level, ["beginner", "intermediate", "expert"]),
    category: d.category ? clean(d.category) : null,
    force: oneOf(d.force, ["push", "pull", "static"]),
    mechanic: oneOf(d.mechanic, ["compound", "isolation"]),
    primary_muscles: primary,
    secondary_muscles: secondary,
    equipment_detail: d.equipment ? clean(d.equipment) : null,
    steps: d.instructions.map(clean).filter(Boolean).slice(0, 40),
  };
}

export interface ExistingExercise {
  id: string;
  name: string;
  owner_coach_id: string | null;
  source: string;
}

export interface ImportPlan {
  /** Brand-new exercises (deterministic ids). */
  create: { externalId: string; id: string; fields: ExerciseFields; aliases: string[] }[];
  /** Exercises imported before: refresh the details, keep the id. */
  refresh: { externalId: string; id: string; fields: ExerciseFields; aliases: string[] }[];
  /** One of our built-ins: add the details it lacks and the dataset's name as an alternative name; never rename or retype it. */
  enrich: { externalId: string; id: string; builtInName: string; details: Pick<ExerciseFields, "level" | "category" | "force" | "mechanic" | "primary_muscles" | "secondary_muscles" | "equipment_detail" | "steps">; aliases: string[] }[];
  /** Built-ins the dataset has nothing for: they still get their everyday alternative names ("rdl", "bench"). */
  aliasOnly: { id: string; name: string; aliases: string[] }[];
  /** Every dataset id and the exercise it ended up as (new, refreshed or built-in), for the import map. */
  map: { externalId: string; exerciseId: string }[];
  skipped: { externalId: string; name: string; reason: string }[];
}

/**
 * What to write. `existing` is every exercise the platform already has that is NOT a coach's own (the built-ins and anything
 * imported before). Coaches' own exercises are never touched, and an imported name never collides with one because a coach's
 * name only has to be unique among that coach's.
 */
export function planImport(dataset: DatasetExercise[], existing: ExistingExercise[]): ImportPlan {
  const plan: ImportPlan = { create: [], refresh: [], enrich: [], aliasOnly: [], map: [], skipped: [] };
  const builtIns = existing.filter((e) => e.owner_coach_id === null && e.source === "builtin");
  const builtInByCompact = new Map(builtIns.map((e) => [compact(e.name), e]));
  const builtInByName = new Map(builtIns.map((e) => [e.name, e]));
  const importedIds = new Set(existing.filter((e) => e.source === SOURCE).map((e) => e.id));
  const takenNames = new Set(existing.filter((e) => e.owner_coach_id === null).map((e) => e.name.toLowerCase()));
  const enriched = new Set<string>();
  const seenNames = new Set<string>();

  for (const d of dataset) {
    const fields = mapDatasetExercise(d);
    const target = builtInByName.get(SAME_AS_BUILT_IN[d.name] ?? "") ?? builtInByCompact.get(compact(d.name));
    if (target) {
      plan.map.push({ externalId: d.id, exerciseId: target.id });
      // Only the first dataset entry for a built-in supplies its details; the others are recorded and left.
      if (enriched.has(target.id)) continue;
      enriched.add(target.id);
      // The built-in keeps its own name, group, equipment and type; only the rest of the dataset's details are offered.
      const details = { level: fields.level, category: fields.category, force: fields.force, mechanic: fields.mechanic, primary_muscles: fields.primary_muscles, secondary_muscles: fields.secondary_muscles, equipment_detail: fields.equipment_detail, steps: fields.steps };
      plan.enrich.push({
        externalId: d.id,
        id: target.id,
        builtInName: target.name,
        details,
        aliases: uniq([...builtInAliasesFor(target.name), ...(compact(d.name) === compact(target.name) ? [] : [clean(d.name)])]).slice(0, 20),
      });
      continue;
    }
    const id = importedId(d.id);
    // If the tidied name collides with another exercise, keep the dataset's own wording rather than skip it.
    if ((takenNames.has(fields.name.toLowerCase()) && !importedIds.has(id)) || seenNames.has(fields.name.toLowerCase())) fields.name = clean(d.name).slice(0, 80);
    const key = fields.name.toLowerCase();
    // A name already taken by something else in the platform library (and not by this same import) is skipped, never duplicated.
    if ((takenNames.has(key) && !importedIds.has(id)) || seenNames.has(key)) {
      plan.skipped.push({ externalId: d.id, name: d.name, reason: "another exercise already has this name" });
      continue;
    }
    seenNames.add(key);
    plan.map.push({ externalId: d.id, exerciseId: id });
    (importedIds.has(id) ? plan.refresh : plan.create).push({ externalId: d.id, id, fields, aliases: [] });
  }
  for (const b of builtIns) {
    const aliases = builtInAliasesFor(b.name);
    if (!enriched.has(b.id) && aliases.length > 0) plan.aliasOnly.push({ id: b.id, name: b.name, aliases });
  }
  return plan;
}
