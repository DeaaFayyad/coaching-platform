import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { ProgramBuilder } from "@/components/coach/program-builder";
import { Badge } from "@/components/ui/badge";
import { requireCoach } from "@/lib/auth/session";
import { getCoachPickerContext, getProgram, listExercises } from "@/lib/data/training";
import { formatDMY } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Program builder" };

export default async function ProgramBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();

  const supabase = await createClient();
  const loaded = await getProgram(supabase, id);
  if (!loaded) notFound();
  const { program, tree } = loaded;

  const [exercises, client, pickerContext] = await Promise.all([
    listExercises(supabase, { includeArchived: true }),
    program.client_id ? supabase.from("clients").select("id, full_name").eq("id", program.client_id).maybeSingle() : Promise.resolve({ data: null }),
    getCoachPickerContext(supabase),
  ]);

  return (
    <>
      <Link href="/coach/programs" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Programs
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant={program.is_template ? "secondary" : "default"}>{program.is_template ? "Template" : "Client program"}</Badge>
        {client.data ? (
          <Link href={`/coach/clients/${client.data.id}`} className="underline-offset-4 hover:underline">
            {client.data.full_name}
          </Link>
        ) : null}
        {program.start_date ? <span>Started {formatDMY(program.start_date)}</span> : null}
      </div>
      <ProgramBuilder
        // Remount if the server copy changes identity (e.g. navigating between programs).
        key={program.id}
        initial={tree}
        exercises={exercises.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, archived: e.archived, exercise_type: e.exercise_type, aliases: e.aliases, source: e.source, popular: e.popular, owner_coach_id: e.owner_coach_id }))}
        recentIds={pickerContext.recentIds}
        favouriteIds={pickerContext.favouriteIds}
        context={{ isTemplate: program.is_template, clientName: client.data?.full_name ?? null, status: program.status }}
      />
    </>
  );
}
