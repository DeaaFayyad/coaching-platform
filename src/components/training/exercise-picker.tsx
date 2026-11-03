"use client";

import { plural } from "@/lib/format/plural";
import { SearchIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { SegmentedControl } from "@/components/ds/segmented-control";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createExerciseInline, requestExercise, setExerciseFavourite } from "@/lib/actions/exercises";
import { searchExercises, type SearchableExercise, type SearchScope } from "@/lib/exercises/search";
import { EXERCISE_TYPES, TYPE_SPECS, guessExerciseType, type ExerciseType } from "@/lib/training/exercise-types";
import { cn } from "@/lib/utils";

export interface PickerExercise extends SearchableExercise {
  exercise_type: ExerciseType;
}

const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "full_body"] as const;
const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "other"] as const;
const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const PAGE = 40;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercises: PickerExercise[];
  /** Most recently used first. */
  recentIds: string[];
  favouriteIds: string[];
  onPick: (exercise: PickerExercise) => void;
  /** A coach can make a custom exercise and ask for one to be added; a client can ask their coach. */
  role: "coach" | "client";
  coachName?: string;
  title?: string;
}

/**
 * Find an exercise: type any name people use ("rdl", "lat pull down", "bench"), narrow by muscle or equipment, or go to your
 * recent, starred or own exercises. When nothing matches, a coach can create it right there (and must say how it is logged)
 * or ask for it to be added to the library; a client is pointed to their coach. Searching happens in the browser.
 */
export function ExercisePicker({ open, onOpenChange, exercises, recentIds, favouriteIds, onPick, role, coachName, title = "Add exercise" }: Props) {
  const [extra, setExtra] = useState<PickerExercise[]>([]);
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [scope, setScope] = useState<SearchScope>("all");
  const [shown, setShown] = useState(PAGE);
  const [stars, setStars] = useState(() => new Set(favouriteIds));
  const [creating, setCreating] = useState<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  const all = useMemo(() => [...extra, ...exercises], [extra, exercises]);
  const hits = useMemo(() => searchExercises(all, query, { muscle, equipment, scope }, { recent: recentIds, favourites: stars }, 400), [all, query, muscle, equipment, scope, recentIds, stars]);
  const narrowed = Boolean(muscle || equipment || scope !== "all");

  const reset = () => {
    setQuery("");
    setMuscle(null);
    setEquipment(null);
    setScope("all");
    setShown(PAGE);
    setCreating(null);
  };
  const choose = (e: PickerExercise) => {
    onPick(e);
    onOpenChange(false);
    reset();
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
      title={creating !== null ? "New exercise" : title}
      description={creating !== null ? "Say how it is logged, so the right boxes show up." : `${plural(all.filter((e) => !e.archived).length, "exercise")}. Type a name, or filter.`}
      className="min-h-[75dvh] md:min-h-[34rem] md:max-w-xl"
      initialFocus={creating === null ? searchBox : undefined}
    >
      {creating !== null ? (
        <CreateForm
          initialName={creating}
          onCancel={() => setCreating(null)}
          onCreated={(row) => {
            setExtra((x) => [row, ...x]);
            choose(row);
          }}
        />
      ) : (
        <div className="grid gap-3 pb-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden />
            <Input
              ref={searchBox}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE);
              }}
              placeholder="Search, e.g. rdl, lat pull down, bench"
              aria-label="Search exercises"
              className="h-12 pl-9 text-base"
              autoComplete="off"
              enterKeyHint="search"
            />
          </div>

          <SegmentedControl<SearchScope>
            label="Which exercises"
            size="sm"
            fullWidth
            value={scope}
            onChange={(v) => {
              setScope(v);
              setShown(PAGE);
            }}
            options={[
              { value: "all", label: "All" },
              { value: "recent", label: "Recent" },
              { value: "favourites", label: "Starred" },
              { value: "custom", label: "Custom" },
            ]}
          />

          <div role="group" aria-label="Muscle group" className="scrollbar-none -mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1">
            {MUSCLES.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={muscle === m}
                onClick={() => {
                  setMuscle(muscle === m ? null : m);
                  setShown(PAGE);
                }}
                className={cn("min-h-9 shrink-0 rounded-full border px-3 text-caption font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", muscle === m ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground")}
              >
                {pretty(m)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-caption text-muted-foreground">
            <label htmlFor="picker-equipment">Equipment</label>
            <select
              id="picker-equipment"
              value={equipment ?? ""}
              onChange={(e) => {
                setEquipment(e.target.value || null);
                setShown(PAGE);
              }}
              className="h-10 rounded-lg border bg-background px-2 text-body text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="">Any</option>
              {EQUIPMENT.map((q) => (
                <option key={q} value={q}>
                  {pretty(q)}
                </option>
              ))}
            </select>
          </div>

          {hits.length === 0 ? (
            <NoMatch query={query.trim()} narrowed={narrowed} role={role} coachName={coachName} onCreate={() => setCreating(query.trim())} onClear={reset} />
          ) : (
            <>
              <ul className="grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10" aria-label="Exercises">
                {hits.slice(0, shown).map(({ exercise: e, matchedAlias }) => {
                  const starred = stars.has(e.id);
                  return (
                    <li key={e.id} className="flex items-stretch">
                      <button type="button" onClick={() => choose(e as PickerExercise)} className="grid min-h-14 min-w-0 flex-1 gap-0.5 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                        <span className="truncate text-body font-medium">{e.name}</span>
                        <span className="truncate text-caption text-muted-foreground">
                          {pretty(e.muscle_group)} · {pretty(e.equipment)} · {TYPE_SPECS[(e.exercise_type ?? "weight_reps") as ExerciseType].label}
                          {matchedAlias ? ` · also “${matchedAlias}”` : ""}
                          {e.owner_coach_id ? " · custom" : ""}
                        </span>
                      </button>
                      <StarButton exerciseId={e.id} name={e.name} on={starred} onChange={(on) => setStars((s) => new Set(on ? [...s, e.id] : [...s].filter((x) => x !== e.id)))} />
                    </li>
                  );
                })}
              </ul>
              {hits.length > shown ? (
                <Button type="button" variant="outline" className="h-11" onClick={() => setShown((n) => n + PAGE)}>
                  Show more ({hits.length - shown} more)
                </Button>
              ) : null}
              {role === "coach" && query.trim() ? (
                <Button type="button" variant="ghost" className="h-11 justify-start text-muted-foreground" onClick={() => setCreating(query.trim())}>
                  + Create “{query.trim()}” as a new exercise
                </Button>
              ) : null}
            </>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function StarButton({ exerciseId, name, on, onChange }: { exerciseId: string; name: string; on: boolean; onChange: (on: boolean) => void }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${on ? "Remove from starred" : "Star"} ${name}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const next = !on;
          onChange(next); // show it at once; undo below if the save fails
          const res = await setExerciseFavourite({ exercise_id: exerciseId, on: next });
          if (!res.ok) {
            onChange(!next);
            toast.error(res.message);
          }
        })
      }
      className="flex w-12 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
    >
      <StarIcon className={cn("size-5", on && "fill-primary text-primary")} aria-hidden />
    </button>
  );
}

function NoMatch({ query, narrowed, role, coachName, onCreate, onClear }: { query: string; narrowed: boolean; role: "coach" | "client"; coachName?: string; onCreate: () => void; onClear: () => void }) {
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState(false);
  const first = coachName?.split(/\s+/)[0] || "your coach";
  return (
    <EmptyState
      illustration="search"
      title={query ? `Nothing called “${query}”` : "Nothing here yet"}
      description={narrowed && !query ? "Try clearing the filters." : role === "coach" ? "Create it now and use it straight away, or ask for it to be added to the library for everyone." : `Not in the library? Ask ${first} to add it.`}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {narrowed ? (
            <Button type="button" variant="outline" className="h-11" onClick={onClear}>
              Clear filters
            </Button>
          ) : null}
          {role === "coach" && query ? (
            <>
              <Button type="button" className="h-11" onClick={onCreate}>
                Create “{query}”
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={pending || asked}
                onClick={() =>
                  start(async () => {
                    const res = await requestExercise({ name: query });
                    if (res.ok) {
                      setAsked(true);
                      toast.success(res.data.message);
                    } else toast.error(res.message);
                  })
                }
              >
                {asked ? "Requested" : "Ask for it to be added"}
              </Button>
            </>
          ) : null}
          {role === "client" ? (
            <Button asChild variant="outline" className="h-11">
              <Link href="/client/chat">Message {first}</Link>
            </Button>
          ) : null}
        </div>
      }
    />
  );
}

function CreateForm({ initialName, onCancel, onCreated }: { initialName: string; onCancel: () => void; onCreated: (row: PickerExercise) => void }) {
  const [name, setName] = useState(initialName);
  const [type, setType] = useState<ExerciseType>(() => guessExerciseType({ name: initialName }));
  const [muscle, setMuscle] = useState<string>("full_body");
  const [equipment, setEquipment] = useState<string>("other");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="grid gap-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await createExerciseInline({ name, muscle_group: muscle as never, equipment: equipment as never, exercise_type: type });
          if (!res.ok) {
            setError(res.fieldErrors?.name?.[0] ? `Name: ${res.fieldErrors.name[0]}` : res.message);
            return;
          }
          toast.success(`${res.data.name} added`);
          onCreated({ ...res.data, exercise_type: res.data.exercise_type } as PickerExercise);
        });
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor="new-exercise-name" className="text-body font-medium">
          Name
        </label>
        <Input id="new-exercise-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required className="h-12 text-base" autoComplete="off" />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-body font-medium">How is it logged?</legend>
        {EXERCISE_TYPES.map((t) => (
          <div key={t} className={cn("relative flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50", type === t ? "border-primary bg-brand-soft" : "bg-card")}>
            <input id={`new-exercise-type-${t}`} type="radio" name="exercise_type" value={t} checked={type === t} onChange={() => setType(t)} aria-describedby={`new-exercise-type-${t}-hint`} className="size-4 accent-[var(--primary)]" />
            <div className="grid">
              {/* The label's ::after stretches over the whole card, so the entire card is the tap target. */}
              <label htmlFor={`new-exercise-type-${t}`} className="cursor-pointer text-body font-medium after:absolute after:inset-0">
                {TYPE_SPECS[t].label}
              </label>
              <span id={`new-exercise-type-${t}-hint`} className="text-caption text-muted-foreground">
                {TYPE_SPECS[t].blurb}
              </span>
            </div>
          </div>
        ))}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <label htmlFor="new-exercise-muscle" className="text-body font-medium">
            Main muscle
          </label>
          <select id="new-exercise-muscle" value={muscle} onChange={(e) => setMuscle(e.target.value)} className="h-12 rounded-lg border bg-background px-2 text-body outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {MUSCLES.map((m) => (
              <option key={m} value={m}>
                {pretty(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="new-exercise-equipment" className="text-body font-medium">
            Equipment
          </label>
          <select id="new-exercise-equipment" value={equipment} onChange={(e) => setEquipment(e.target.value)} className="h-12 rounded-lg border bg-background px-2 text-body outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {EQUIPMENT.map((q) => (
              <option key={q} value={q}>
                {pretty(q)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-12 flex-1" onClick={onCancel} disabled={pending}>
          Back
        </Button>
        <Button type="submit" className="h-12 flex-1 text-base" disabled={pending || name.trim() === ""} aria-busy={pending}>
          Create and use
        </Button>
      </div>
    </form>
  );
}
