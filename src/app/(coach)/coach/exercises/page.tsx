import type { Metadata } from "next";
import { ExerciseDialog, ExerciseLibrary } from "@/components/coach/exercise-library";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";
import { listExercises } from "@/lib/data/training";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Exercises" };

export default async function ExercisesPage() {
  const ctx = await requireCoach();
  const supabase = await createClient();
  const exercises = await listExercises(supabase, { includeArchived: true });
  const builtIn = exercises.filter((e) => e.owner_coach_id === null).length;

  return (
    <>
      <PageHeader
        title="Exercises"
        description={`${builtIn} built-in exercises plus ${exercises.length - builtIn} of your own.`}
        actions={<ExerciseDialog />}
      />
      <ExerciseLibrary exercises={exercises} coachId={ctx.coach.id} />
    </>
  );
}
