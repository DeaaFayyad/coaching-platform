"use client";

import { ExternalLinkIcon, PencilIcon, PlusIcon, SearchIcon, StarIcon } from "lucide-react";
import { useActionState, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/shared/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ExerciseSheet } from "@/components/training/exercise-sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createExercise, requestExercise, setExerciseArchived, setExerciseFavourite, updateExercise } from "@/lib/actions/exercises";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { Constants } from "@/lib/db/types";
import type { ExerciseRow } from "@/lib/data/training";
import { searchExercises } from "@/lib/exercises/search";
import { EXERCISE_TYPES, TYPE_SPECS, type ExerciseType } from "@/lib/training/exercise-types";
import { cn } from "@/lib/utils";

const label = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const MUSCLE_OPTIONS = Constants.public.Enums.muscle_group.map((v) => ({ value: v, label: label(v) }));
const EQUIPMENT_OPTIONS = Constants.public.Enums.equipment_type.map((v) => ({ value: v, label: label(v) }));
const TYPE_OPTIONS = EXERCISE_TYPES.map((t) => ({ value: t, label: `${TYPE_SPECS[t].label}: ${TYPE_SPECS[t].blurb}` }));

function ExerciseForm({ exercise }: { exercise?: ExerciseRow }) {
  const [state, action] = useActionState<ActionState, FormData>(exercise ? updateExercise : createExercise, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {exercise ? <input type="hidden" name="id" value={exercise.id} /> : null}
      <TextField label="Name" name="name" required defaultValue={exercise?.name} state={state} />
      <SelectField label="How is it logged?" name="exercise_type" defaultValue={exercise?.exercise_type ?? "weight_reps"} options={TYPE_OPTIONS} state={state} />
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

const PAGE = 60;

function RequestExerciseDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Request an exercise</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request an exercise</DialogTitle>
          <DialogDescription>Can&apos;t find it? Tell us what is missing and it goes on the list to be added to the library for everyone.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await requestExercise({ name, note });
              if (res.ok) {
                toast.success(res.data.message);
                setName("");
                setNote("");
                setOpen(false);
              } else toast.error(res.message);
            });
          }}
        >
          <div className="grid gap-1.5">
            <label htmlFor="request-name" className="text-sm font-medium">
              Exercise name
            </label>
            <Input id="request-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="request-note" className="text-sm font-medium">
              Anything we should know? (optional)
            </label>
            <Textarea id="request-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />
          </div>
          <Button type="submit" disabled={pending || name.trim() === ""} aria-busy={pending}>
            Send request
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExerciseLibrary({ exercises, coachId, favouriteIds = [] }: { exercises: ExerciseRow[]; coachId: string; favouriteIds?: string[] }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("all");
  const [equipment, setEquipment] = useState("all");
  const [type, setType] = useState<ExerciseType | "all">("all");
  const [scope, setScope] = useState<"all" | "custom" | "favourites">("all");
  const [showArchived, setShowArchived] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [stars, setStars] = useState(() => new Set(favouriteIds));
  const [sheet, setSheet] = useState<{ id: string; name: string } | null>(null);

  const rows = useMemo(() => {
    const hits = searchExercises(
      exercises.map((e) => ({ id: e.id, name: e.name, aliases: e.aliases, muscle_group: e.muscle_group, equipment: e.equipment, exercise_type: e.exercise_type, owner_coach_id: e.owner_coach_id, source: e.source, popular: e.popular, archived: showArchived ? false : e.archived })),
      query,
      { muscle: muscle === "all" ? null : muscle, equipment: equipment === "all" ? null : equipment, type: type === "all" ? null : type, scope },
      { favourites: stars },
      2000,
    );
    const byId = new Map(exercises.map((e) => [e.id, e]));
    return hits.map((h) => ({ row: byId.get(h.exercise.id) as ExerciseRow, alias: h.matchedAlias }));
  }, [exercises, query, muscle, equipment, type, scope, showArchived, stars]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search, e.g. rdl, lat pull down, bench"
            aria-label="Search exercises"
            className="pl-8"
          />
        </div>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label="Filter by muscle group" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30">
          <option value="all">All muscle groups</option>
          {MUSCLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select value={equipment} onChange={(e) => setEquipment(e.target.value)} aria-label="Filter by equipment" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30">
          <option value="all">Any equipment</option>
          {EQUIPMENT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value as ExerciseType | "all")} aria-label="Filter by how it is logged" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30">
          <option value="all">Any type</option>
          {EXERCISE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_SPECS[t].label}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Show" className="flex gap-1">
          {(["all", "custom", "favourites"] as const).map((s) => (
            <Button key={s} size="sm" variant={scope === s ? "default" : "ghost"} aria-pressed={scope === s} onClick={() => setScope(s)}>
              {s === "all" ? "Everything" : s === "custom" ? "My custom" : "Starred"}
            </Button>
          ))}
        </div>
        <label htmlFor="show-archived" className="flex items-center gap-2 text-sm text-muted-foreground">
          <input id="show-archived" type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4" />
          Show archived
        </label>
        <div className="ml-auto">
          <RequestExerciseDialog />
        </div>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {rows.length} {rows.length === 1 ? "exercise" : "exercises"}
      </p>

      {rows.length === 0 ? (
        <EmptyState illustration="search" title="No exercises match" description="Try another search, add your own custom exercise, or request one for the library." action={<ExerciseDialog />} />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Exercise</TableHead>
                <TableHead>Muscle group</TableHead>
                <TableHead className="hidden sm:table-cell">Equipment</TableHead>
                <TableHead className="hidden md:table-cell">Logged as</TableHead>
                <TableHead className="w-24 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, shown).map(({ row: e, alias }) => {
                const mine = e.owner_coach_id === coachId;
                const starred = stars.has(e.id);
                return (
                  <TableRow key={e.id} className={cn(e.archived && "opacity-60")}>
                    <TableCell>
                      <button type="button" onClick={() => setSheet({ id: e.id, name: e.name })} className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline">
                        {e.name}
                      </button>{" "}
                      {alias ? <span className="text-xs text-muted-foreground">also “{alias}”</span> : null}{" "}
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
                    <TableCell className="hidden md:table-cell">{TYPE_SPECS[e.exercise_type].label}</TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-pressed={starred}
                          aria-label={`${starred ? "Remove from starred" : "Star"} ${e.name}`}
                          onClick={async () => {
                            setStars((s) => new Set(starred ? [...s].filter((x) => x !== e.id) : [...s, e.id]));
                            const res = await setExerciseFavourite({ exercise_id: e.id, on: !starred });
                            if (!res.ok) {
                              setStars((s) => new Set(starred ? [...s, e.id] : [...s].filter((x) => x !== e.id)));
                              toast.error(res.message);
                            }
                          }}
                        >
                          <StarIcon className={starred ? "fill-primary text-primary" : ""} aria-hidden />
                        </Button>
                        {mine ? (
                          <>
                            <ExerciseDialog exercise={e} />
                            <ActionButton action={setExerciseArchived} fields={{ id: e.id, archived: String(!e.archived) }} variant="ghost" size="xs">
                              {e.archived ? "Restore" : "Archive"}
                            </ActionButton>
                          </>
                        ) : null}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.length > shown ? (
        <Button variant="outline" className="justify-self-center" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({rows.length - shown} more)
        </Button>
      ) : null}
      <ExerciseSheet exerciseId={sheet?.id ?? null} name={sheet?.name} open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} />
    </div>
  );
}

export { ExerciseDialog };
