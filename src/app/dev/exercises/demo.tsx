"use client";

import { useState } from "react";
import { SetRow } from "@/components/client/workout-logger";
import { ExercisePicker, type PickerExercise } from "@/components/training/exercise-picker";
import { ExerciseDetailView } from "@/components/training/exercise-sheet";
import { Button } from "@/components/ui/button";
import type { ExerciseDetail } from "@/lib/data/exercise-detail";
import { BUILT_IN_ALIASES } from "@/lib/exercises/aliases";
import { EXERCISE_TYPES, TYPE_SPECS, guessExerciseType, type ExerciseType } from "@/lib/training/exercise-types";

const GROUP: Record<string, string> = { quadriceps: "quads", abdominals: "core", lats: "back", "middle back": "back", "lower back": "back", traps: "shoulders", adductors: "glutes", abductors: "glutes", neck: "shoulders" };
const BUILT_INS = ["Barbell Bench Press", "Barbell Back Squat", "Romanian Deadlift", "Lat Pulldown", "Pull-Up", "Push-Up", "Plank", "Dumbbell Curl", "Barbell Overhead Press", "Walking Lunge"];

const DETAIL: ExerciseDetail = {
  id: "x", name: "Barbell Back Squat", muscleGroup: "quads", equipment: "barbell", equipmentDetail: "barbell", exerciseType: "weight_reps", level: "beginner", category: "strength", force: "push", mechanic: "compound",
  primaryMuscles: ["quads"], secondaryMuscles: ["glutes", "hamstrings", "calves", "lower_back"],
  steps: ["Set the bar on your upper back, feet shoulder width apart.", "Brace, then sit down and back until your thighs are parallel.", "Drive up through the mid-foot and stand tall."],
  images: [], source: { label: "Built-in library", license: "Unlicense (public domain dedication); see docs/exercise-data.md" },
  cues: "Chest proud, knees out. Own the brace before you move.", video: { provider: "youtube", label: "YouTube", url: "https://youtu.be/example" },
  myNote: { cues: "Chest proud, knees out. Own the brace before you move.", videoUrl: "https://youtu.be/example" }, isFavourite: true,
  history: [{ date: "2026-11-02", summary: "60 kg × 8, 8, 7", best: "Best set (volume) 480 kg: 60 kg × 8" }, { date: "2026-10-26", summary: "57.5 kg × 8, 8, 8", best: "Best set (volume) 460 kg: 57.5 kg × 8" }, { date: "2026-10-19", summary: "55 kg × 8, 8, 8", best: "Best set (volume) 440 kg: 55 kg × 8" }],
  records: { summary: "Heaviest 62.5 kg · Est. 1RM 78.1 kg", record: { exerciseId: "x", achievedOn: "2026-10-12", maxWeight: 62.5, est1rm: 78.1, maxReps: null } },
  est1rm: [{ date: "2026-10-05", value: 68 }, { date: "2026-10-12", value: 72.5 }, { date: "2026-10-19", value: 73.3 }, { date: "2026-10-26", value: 76.7 }, { date: "2026-11-02", value: 78.1 }],
};

const blank = { id: "s", weight: "", reps: "", rpe: "", duration: "", distance: "", done: false, setType: "normal" as const };
const SAMPLE_SET: Record<ExerciseType, Partial<typeof blank>> = {
  weight_reps: { weight: "60", reps: "8", done: true }, bodyweight_reps: { reps: "12" }, weighted_bodyweight: { weight: "10", reps: "6" }, assisted_bodyweight: { weight: "25", reps: "5" },
  duration: { duration: "1:15", done: true }, distance_duration: { distance: "5.2", duration: "30:00" }, weight_duration: { weight: "40", duration: "0:45" },
};

export function Demo({ sample }: { sample: { id: string; name: string; equipment: string | null; muscle: string | null; category: string }[] }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const exercises: PickerExercise[] = [
    ...BUILT_INS.map((name, i) => ({ id: `b${i}`, name, muscle_group: i % 2 ? "back" : "chest", equipment: "barbell", exercise_type: guessExerciseType({ name, equipment: name === "Plank" ? "body only" : "barbell" }), aliases: BUILT_IN_ALIASES[name.toLowerCase()] ?? [], source: "builtin" })),
    ...sample.map((s) => ({ id: s.id, name: s.name, muscle_group: GROUP[s.muscle ?? ""] ?? s.muscle ?? "full_body", equipment: s.equipment === "body only" ? "bodyweight" : (s.equipment ?? "other"), exercise_type: guessExerciseType({ name: s.name, equipment: s.equipment, category: s.category }), aliases: [], source: "free-exercise-db" })),
  ] as PickerExercise[];
  return (
    <main className="mx-auto grid max-w-lg gap-8 px-4 py-6">
      <h1 className="text-title">Exercise library</h1>
      <section className="grid gap-3">
        <h2 className="text-headline">Picker</h2>
        <Button onClick={() => setOpen(true)} className="h-12">
          Add exercise
        </Button>
        {picked ? <p className="text-caption text-muted-foreground">Picked: {picked}</p> : null}
        <ExercisePicker open={open} onOpenChange={setOpen} exercises={exercises} recentIds={["b1", "b0"]} favouriteIds={["b2"]} role="coach" onPick={(e) => setPicked(e.name)} />
      </section>
      <section className="grid gap-3">
        <h2 className="text-headline">Set rows, one for each way of logging</h2>
        {EXERCISE_TYPES.map((t) => (
          <div key={t} className="grid gap-1.5 rounded-2xl border bg-card p-3">
            <p className="text-caption text-muted-foreground">{TYPE_SPECS[t].label}</p>
            <ul className="grid gap-2">
              <SetRow index={0} set={{ ...blank, ...SAMPLE_SET[t] }} type={t} trackRpe placeholderWeight="" placeholderReps="" placeholderDuration="" placeholderDistance="" exerciseName={TYPE_SPECS[t].label} onChange={() => {}} onToggleDone={() => {}} />
              <SetRow index={1} set={blank} type={t} trackRpe={false} placeholderWeight="" placeholderReps="8" placeholderDuration="" placeholderDistance="" exerciseName={TYPE_SPECS[t].label} onChange={() => {}} onToggleDone={() => {}} />
            </ul>
          </div>
        ))}
      </section>
      <section className="grid gap-3 rounded-3xl border bg-popover p-5">
        <h2 className="text-headline">Exercise sheet</h2>
        <ExerciseDetailView detail={DETAIL} onChange={() => {}} />
      </section>
    </main>
  );
}
