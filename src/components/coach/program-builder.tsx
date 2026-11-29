"use client";

import { plural } from "@/lib/format/plural";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ZodError } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgramCalendar } from "@/components/coach/program-calendar";
import { SegmentedControl } from "@/components/ds/segmented-control";
import { ExercisePicker, type PickerExercise } from "@/components/training/exercise-picker";
import { moveDay } from "@/lib/training/program-calendar";
import type { ExerciseType } from "@/lib/training/exercise-types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveProgram } from "@/lib/actions/programs";
import { cloneWeek, emptyDay, emptyWeek, moveItem, newExercise, type ProgramTree, type TreeDay, type TreeExercise } from "@/lib/training/tree";
import { programTreeSchema } from "@/lib/validation/training";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/shared/confirm";

export interface BuilderExercise {
  id: string;
  name: string;
  muscle_group: string;
  equipment: string;
  archived: boolean;
  exercise_type?: ExerciseType;
  aliases?: string[];
  source?: string;
  owner_coach_id?: string | null;
  popular?: boolean;
}

interface BuilderContext {
  isTemplate: boolean;
  clientName: string | null;
  status: "active" | "completed" | "cancelled";
}

const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Week 2 › Upper › Barbell Row: At least 1 set" instead of a raw schema path. */
function describeIssue(tree: ProgramTree, names: Map<string, BuilderExercise>, error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Please check the program and try again.";
  const path = issue.path;
  const parts: string[] = [];
  if (path[0] === "weeks" && typeof path[1] === "number") {
    parts.push(`Week ${path[1] + 1}`);
    const week = tree.weeks[path[1]];
    if (path[2] === "days" && typeof path[3] === "number") {
      const day = week?.days[path[3]];
      parts.push(day?.name || `Day ${path[3] + 1}`);
      if (path[4] === "exercises" && typeof path[5] === "number") {
        const ex = day?.exercises[path[5]];
        parts.push((ex && names.get(ex.exercise_id)?.name) || `Exercise ${path[5] + 1}`);
      }
    }
  }
  return `${parts.length ? `${parts.join(" › ")}: ` : ""}${issue.message}`;
}

function MiniField({ label, children, className }: { label: string; children: (id: string) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn("grid gap-1", className)}>
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

const numberOrNull = (v: string): number | null => {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function ExerciseRow({
  ex,
  info,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  ex: TreeExercise;
  info?: BuilderExercise;
  index: number;
  count: number;
  onChange: (patch: Partial<TreeExercise>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const name = info?.name ?? "Unknown exercise";
  return (
    <li className="rounded-lg border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{name}</p>
          {info ? (
            <p className="text-xs text-muted-foreground">
              {pretty(info.muscle_group)} · {pretty(info.equipment)}
              {info.archived ? " · archived" : ""}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0">
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${name} up`}>
            <ArrowUpIcon aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => onMove(1)} disabled={index === count - 1} aria-label={`Move ${name} down`}>
            <ArrowDownIcon aria-hidden />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${name}`}>
            <Trash2Icon aria-hidden />
          </Button>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
        <MiniField label="Sets">
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              value={ex.sets}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (!Number.isNaN(n)) onChange({ sets: Math.min(20, Math.max(1, n)) });
              }}
            />
          )}
        </MiniField>
        <MiniField label="Reps">
          {(id) => <Input id={id} value={ex.reps} maxLength={20} placeholder="8-10" onChange={(e) => onChange({ reps: e.target.value })} />}
        </MiniField>
        <MiniField label="Load (kg)">
          {(id) => <Input id={id} type="number" inputMode="decimal" step="0.5" min={0} value={ex.target_load_kg ?? ""} onChange={(e) => onChange({ target_load_kg: numberOrNull(e.target.value) })} />}
        </MiniField>
        <MiniField label="RPE">
          {(id) => <Input id={id} type="number" inputMode="decimal" step="0.5" min={1} max={10} value={ex.target_rpe ?? ""} onChange={(e) => onChange({ target_rpe: numberOrNull(e.target.value) })} />}
        </MiniField>
        <MiniField label="Rest (sec)">
          {(id) => <Input id={id} type="number" inputMode="numeric" step="15" min={0} max={1800} value={ex.rest_seconds ?? ""} onChange={(e) => onChange({ rest_seconds: numberOrNull(e.target.value) === null ? null : Math.round(numberOrNull(e.target.value) as number) })} />}
        </MiniField>
        <MiniField label="Superset">
          {(id) => <Input id={id} value={ex.superset_group ?? ""} maxLength={10} placeholder="A" onChange={(e) => onChange({ superset_group: e.target.value.trim() === "" ? null : e.target.value })} />}
        </MiniField>
      </div>

      <MiniField label="Notes for your client" className="mt-2">
        {(id) => <Input id={id} value={ex.notes} maxLength={500} placeholder="Cues, tempo, substitutions…" onChange={(e) => onChange({ notes: e.target.value })} />}
      </MiniField>
    </li>
  );
}

export function ProgramBuilder({ initial, exercises, context, recentIds = [], favouriteIds = [] }: { initial: ProgramTree; exercises: BuilderExercise[]; context: BuilderContext; recentIds?: string[]; favouriteIds?: string[] }) {
  const [tree, setTree] = useState<ProgramTree>(initial);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial));
  const [weekIndex, setWeekIndex] = useState(0);
  const [view, setView] = useState<"builder" | "calendar">("builder");
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null); // day id the picker is adding to
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const confirm = useConfirm();

  const [created, setCreated] = useState<BuilderExercise[]>([]);
  const names = useMemo(() => new Map([...exercises, ...created].map((e) => [e.id, e])), [exercises, created]);
  const pickerExercises = useMemo<PickerExercise[]>(() => exercises.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, exercise_type: e.exercise_type ?? "weight_reps", aliases: e.aliases ?? [], source: e.source, popular: e.popular, owner_coach_id: e.owner_coach_id ?? null, archived: e.archived })), [exercises]);
  const dirty = JSON.stringify(tree) !== savedJson;
  const wi = Math.min(weekIndex, tree.weeks.length - 1);
  const week = tree.weeks[wi];

  const update = useCallback((fn: (draft: ProgramTree) => void) => {
    setTree((t) => {
      const draft = structuredClone(t);
      fn(draft);
      return draft;
    });
  }, []);

  const save = useCallback(() => {
    setError(null);
    const parsed = programTreeSchema.safeParse(tree);
    if (!parsed.success) {
      setError(describeIssue(tree, names, parsed.error));
      return;
    }
    const snapshot = JSON.stringify(tree);
    startSaving(async () => {
      const result = await saveProgram(parsed.data);
      if (result.ok) {
        setSavedJson(snapshot);
        toast.success("Program saved");
      } else {
        setError(result.message);
      }
    });
  }, [tree, names]);

  // Cmd/Ctrl+S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "s" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        save();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (view !== "builder" || !focusDay) return;
    document.getElementById(`day-card-${focusDay}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [view, focusDay]);

  const addExercise = (dayId: string, exerciseId: string) => {
    update((d) => {
      const day = d.weeks[wi].days.find((x) => x.id === dayId);
      if (day) day.exercises.push(newExercise(exerciseId, day.exercises[day.exercises.length - 1]));
    });
    setPicker(null);
  };

  const dayCountTotal = week?.days.length ?? 0;
  const hasContent = (days: TreeDay[]) => days.some((d) => d.exercises.length > 0);

  return (
    <div className="grid gap-5">
      {!context.isTemplate ? (
        <Alert>
          <AlertDescription>
            This is {context.clientName ?? "a client"}&apos;s own copy{context.status === "active" ? " and it's live: changes you save appear on their Train tab straight away" : ` (${context.status})`}. Templates are never affected by edits here.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="z-20 flex flex-wrap items-center gap-3 border-b bg-background/95 pb-3 backdrop-blur lg:sticky lg:top-0 lg:pt-1">
        <label className="sr-only" htmlFor="program-name">
          Program name
        </label>
        <Input
          id="program-name"
          value={tree.name}
          maxLength={80}
          onChange={(e) => update((d) => void (d.name = e.target.value))}
          className="h-10 min-w-0 flex-1 text-lg font-semibold"
        />
        <div className="flex items-center gap-3">
          <span className={cn("text-sm", dirty ? "text-foreground" : "text-muted-foreground")} role="status">
            {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          <Button onClick={save} disabled={saving || !dirty}>
            {saving ? <Loader2Icon className="animate-spin" aria-hidden /> : <SaveIcon aria-hidden />} Save
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="grid gap-4 pt-4">
          <div className="grid gap-1.5">
            <label htmlFor="program-description" className="text-sm font-medium">
              Description
            </label>
            <Textarea id="program-description" rows={2} maxLength={1000} value={tree.description} onChange={(e) => update((d) => void (d.description = e.target.value))} placeholder="Goal, who it's for, how to progress…" />
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Training days</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((name, i) => {
                const on = tree.schedule_weekdays.includes(i);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => update((d) => void (d.schedule_weekdays = on ? d.schedule_weekdays.filter((x) => x !== i) : [...d.schedule_weekdays, i].sort((a, b) => a - b)))}
                    className={cn(
                      "min-w-14 rounded-lg border px-3 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                    )}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Optional. When the number of ticked weekdays matches the number of days in a week, each day is scheduled for its weekday in order (Day 1 on the first ticked weekday, and so on). Otherwise clients can train in any order.
            </p>
          </fieldset>
        </CardContent>
      </Card>

      <SegmentedControl<"builder" | "calendar"> label="View" value={view} onChange={setView} options={[{ value: "builder", label: "Builder" }, { value: "calendar", label: "Calendar" }]} className="w-fit" />

      {view === "calendar" ? (
        <ProgramCalendar
          tree={tree}
          groupOf={(id) => names.get(id)?.muscle_group}
          onMove={(from, to) => setTree((t) => moveDay(t, from, to))}
          onOpenDay={(w, dayId) => {
            setWeekIndex(w);
            setFocusDay(dayId);
            setView("builder");
          }}
        />
      ) : null}

      {view === "builder" ? (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Weeks" className="flex max-w-full gap-1 overflow-x-auto pb-1">
          {tree.weeks.map((w, i) => (
            <button
              key={w.id}
              role="tab"
              type="button"
              aria-selected={i === wi}
              onClick={() => setWeekIndex(i)}
              className={cn("whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", i === wi ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
            >
              {w.name || `Week ${i + 1}`}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={tree.weeks.length >= 52}
          onClick={() => {
            update((d) => {
              const fresh = emptyWeek(0);
              fresh.days = d.weeks[d.weeks.length - 1].days.map((day, i) => ({ ...emptyDay(i + 1), name: day.name }));
              d.weeks.push(fresh);
            });
            setWeekIndex(tree.weeks.length);
          }}
        >
          <PlusIcon aria-hidden /> Add week
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={tree.weeks.length >= 52}
          onClick={() => {
            update((d) => void d.weeks.splice(wi + 1, 0, cloneWeek(d.weeks[wi])));
            setWeekIndex(wi + 1);
          }}
        >
          <CopyIcon aria-hidden /> Duplicate week
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={tree.weeks.length <= 1}
          onClick={async () => {
            if (hasContent(week.days) && !(await confirm({ title: `Remove ${week.name || `Week ${wi + 1}`}?`, description: "Everything in it goes with it.", confirmLabel: "Remove" }))) return;
            update((d) => void d.weeks.splice(wi, 1));
            setWeekIndex(Math.max(0, wi - 1));
          }}
        >
          <Trash2Icon aria-hidden /> Remove week
        </Button>
      </div>

      {week ? (
        <section aria-label={week.name || `Week ${wi + 1}`} className="grid gap-4">
          <div className="max-w-sm">
            <MiniField label="Week label (optional)">
              {(id) => <Input id={id} value={week.name ?? ""} maxLength={60} placeholder={`Week ${wi + 1}, e.g. Deload`} onChange={(e) => update((d) => void (d.weeks[wi].name = e.target.value === "" ? null : e.target.value))} />}
            </MiniField>
          </div>

          {week.days.length === 0 ? <p className="text-sm text-muted-foreground">No days in this week: it&apos;s a rest week. Add a day if you want training.</p> : null}

          {week.days.map((day, di) => (
            <Card key={day.id} id={`day-card-${day.id}`} className="scroll-mt-24">
              <CardContent className="grid gap-3 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">Day {di + 1}</Badge>
                  <label className="sr-only" htmlFor={`day-name-${day.id}`}>
                    Day name
                  </label>
                  <Input id={`day-name-${day.id}`} value={day.name} maxLength={60} onChange={(e) => update((d) => void (d.weeks[wi].days[di].name = e.target.value))} className="h-9 min-w-0 flex-1 font-medium" />
                  <div className="flex">
                    <Button type="button" variant="ghost" size="icon-sm" disabled={di === 0} onClick={() => update((d) => void (d.weeks[wi].days = moveItem(d.weeks[wi].days, di, -1)))} aria-label={`Move ${day.name} up`}>
                      <ArrowUpIcon aria-hidden />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" disabled={di === dayCountTotal - 1} onClick={() => update((d) => void (d.weeks[wi].days = moveItem(d.weeks[wi].days, di, 1)))} aria-label={`Move ${day.name} down`}>
                      <ArrowDownIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${day.name}`}
                      onClick={async () => {
                        if (day.exercises.length > 0 && !(await confirm({ title: `Remove ${day.name}?`, description: `Its ${plural(day.exercises.length, "exercise")} will go with it.`, confirmLabel: "Remove" }))) return;
                        update((d) => void d.weeks[wi].days.splice(di, 1));
                      }}
                    >
                      <Trash2Icon aria-hidden />
                    </Button>
                  </div>
                </div>

                <Input value={day.notes} maxLength={1000} placeholder="Notes for this day (warm-up, focus…)" aria-label={`Notes for ${day.name}`} onChange={(e) => update((d) => void (d.weeks[wi].days[di].notes = e.target.value))} />

                {day.exercises.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No exercises yet.</p>
                ) : (
                  <ol className="grid gap-2">
                    {day.exercises.map((ex, ei) => (
                      <ExerciseRow
                        key={ex.id}
                        ex={ex}
                        info={names.get(ex.exercise_id)}
                        index={ei}
                        count={day.exercises.length}
                        onChange={(patch) => update((d) => void Object.assign(d.weeks[wi].days[di].exercises[ei], patch))}
                        onMove={(delta) => update((d) => void (d.weeks[wi].days[di].exercises = moveItem(d.weeks[wi].days[di].exercises, ei, delta)))}
                        onRemove={() => update((d) => void d.weeks[wi].days[di].exercises.splice(ei, 1))}
                      />
                    ))}
                  </ol>
                )}

                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setPicker(day.id)} disabled={day.exercises.length >= 40}>
                    <PlusIcon aria-hidden /> Add exercise
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          <div>
            <Button type="button" variant="outline" disabled={week.days.length >= 14} onClick={() => update((d) => void d.weeks[wi].days.push(emptyDay(d.weeks[wi].days.length + 1)))}>
              <PlusIcon aria-hidden /> Add day
            </Button>
          </div>
        </section>
      ) : null}

      </>
      ) : null}

      <ExercisePicker
        open={picker !== null}
        onOpenChange={(o) => !o && setPicker(null)}
        exercises={pickerExercises}
        recentIds={recentIds}
        favouriteIds={favouriteIds}
        role="coach"
        onPick={(e) => {
          // An exercise made in the picker is new to this page: remember its name so the row can show it.
          setCreated((c) => (c.some((x) => x.id === e.id) ? c : [...c, { id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, archived: false }]));
          if (picker) addExercise(picker, e.id);
        }}
      />
    </div>
  );
}
