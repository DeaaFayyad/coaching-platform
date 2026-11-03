import { readFileSync } from "node:fs";
import path from "node:path";
import { notFound } from "next/navigation";
import { Demo } from "./demo";

/** The exercise library screens with made-up data: the picker, the set rows for each kind of exercise, and the exercise sheet. */
export default async function ExercisesPreview() {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const sample = JSON.parse(readFileSync(path.join(process.cwd(), "tests/fixtures/free-exercise-db.sample.json"), "utf8")) as { id: string; name: string; equipment: string | null; primaryMuscles: string[]; category: string }[];
  return <Demo sample={sample.map((s) => ({ id: s.id, name: s.name, equipment: s.equipment, muscle: s.primaryMuscles[0] ?? null, category: s.category }))} />;
}
