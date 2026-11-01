"use client";

import { ExternalLinkIcon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/shared/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createExercise, setExerciseArchived, updateExercise } from "@/lib/actions/exercises";
import { idle, type ActionState } from "@/lib/actions/safe-action";
import { Constants } from "@/lib/db/types";
import type { ExerciseRow } from "@/lib/data/training";
import { cn } from "@/lib/utils";

const label = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const MUSCLE_OPTIONS = Constants.public.Enums.muscle_group.map((v) => ({ value: v, label: label(v) }));
const EQUIPMENT_OPTIONS = Constants.public.Enums.equipment_type.map((v) => ({ value: v, label: label(v) }));

function ExerciseForm({ exercise }: { exercise?: ExerciseRow }) {
  const [state, action] = useActionState<ActionState, FormData>(exercise ? updateExercise : createExercise, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {exercise ? <input type="hidden" name="id" value={exercise.id} /> : null}
      <TextField label="Name" name="name" required defaultValue={exercise?.name} state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Muscle group" name="muscle_group" defaultValue={exercise?.muscle_group ?? "chest"} options={MUSCLE_OPTIONS} state={state} />
        <SelectField label="Equipment" name="equipment" defaultValue={exercise?.equipment ?? "other"} options={EQUIPMENT_OPTIONS} state={state} />
      </div>
      <TextField label="Video link (optional)" name="video_url" type="url" inputMode="url" placeholder="https://" defaultValue={exercise?.video_url ?? ""} state={state} hint="Shown to clients as a how-to link." />
      <TextAreaField label="Coaching cues (optional)" name="instructions" rows={4} defaultValue={exercise?.instructions ?? ""} state={state} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Saving…">{exercise ? "Save changes" : "Add exercise"}</SubmitButton>
    </form>
  );
}

function ExerciseDialog({ exercise }: { exercise?: ExerciseRow }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {exercise ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${exercise.name}`}>
            <PencilIcon aria-hidden />
          </Button>
        ) : (
          <Button>
            <PlusIcon aria-hidden /> Add exercise
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{exercise ? "Edit exercise" : "Add a custom exercise"}</DialogTitle>
          <DialogDescription>{exercise ? "Changes apply everywhere it's used." : "Only you and your clients can see custom exercises."}</DialogDescription>
        </DialogHeader>
        <ExerciseForm exercise={exercise} />
      </DialogContent>
    </Dialog>
  );
}

export function ExerciseLibrary({ exercises, coachId }: { exercises: ExerciseRow[]; coachId: string }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("all");
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [showArchived, setShowArchived] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter(
      (e) =>
        (showArchived || !e.archived) &&
        (scope === "all" || e.owner_coach_id === coachId) &&
        (muscle === "all" || e.muscle_group === muscle) &&
        (!q || e.name.toLowerCase().includes(q)),
    );
  }, [exercises, query, muscle, scope, showArchived, coachId]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search exercises" aria-label="Search exercises" className="pl-8" />
        </div>
        <select
          value={muscle}
          onChange={(e) => setMuscle(e.target.value)}
          aria-label="Filter by muscle group"
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
        >
          <option value="all">All muscle groups</option>
          {MUSCLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Show" className="flex gap-1">
          {(["all", "mine"] as const).map((s) => (
            <Button key={s} size="sm" variant={scope === s ? "default" : "ghost"} aria-pressed={scope === s} onClick={() => setScope(s)}>
              {s === "all" ? "Everything" : "My custom"}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4" />
          Show archived
        </label>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No exercises match" description="Try another search, or add your own custom exercise." />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Exercise</TableHead>
                <TableHead>Muscle group</TableHead>
                <TableHead className="hidden sm:table-cell">Equipment</TableHead>
                <TableHead className="w-24 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => {
                const mine = e.owner_coach_id === coachId;
                return (
                  <TableRow key={e.id} className={cn(e.archived && "opacity-60")}>
                    <TableCell>
                      <span className="font-medium">{e.name}</span>{" "}
                      {mine ? <Badge variant="secondary">Custom</Badge> : null}
                      {e.archived ? <Badge variant="outline">Archived</Badge> : null}
                      {e.video_url ? (
                        <a href={e.video_url} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:underline">
                          Video <ExternalLinkIcon className="size-3" aria-hidden />
                        </a>
                      ) : null}
                    </TableCell>
                    <TableCell>{label(e.muscle_group)}</TableCell>
                    <TableCell className="hidden sm:table-cell">{label(e.equipment)}</TableCell>
                    <TableCell className="text-right">
                      {mine ? (
                        <span className="inline-flex items-center gap-1">
                          <ExerciseDialog exercise={e} />
                          <ActionButton action={setExerciseArchived} fields={{ id: e.id, archived: String(!e.archived) }} variant="ghost" size="xs">
                            {e.archived ? "Restore" : "Archive"}
                          </ActionButton>
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export { ExerciseDialog };
