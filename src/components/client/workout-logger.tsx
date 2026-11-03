"use client";

import { CheckIcon, ChevronDownIcon, Loader2Icon, MinusIcon, PlayCircleIcon, PlusIcon, TimerIcon, TrophyIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/components/shared/form-fields";
import { ExercisePicker, type PickerExercise } from "@/components/training/exercise-picker";
import { ExerciseSheet } from "@/components/training/exercise-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { discardSession, finishWorkout, type FinishedWorkout } from "@/lib/actions/workouts";
import { idle, type ActionState } from "@/lib/actions/safe-action";
import type { LoggerData, LoggerExercise } from "@/lib/data/training";
import { TYPE_SPECS, formatDuration, parseDuration, parseKm, type ExerciseType } from "@/lib/training/exercise-types";
import { summariseLast } from "@/lib/training/last-session";
import { describePr } from "@/lib/training/pr";
import { cn } from "@/lib/utils";

interface SetDraft {
  id: string;
  weight: string;
  reps: string;
  rpe: string;
  /** Time, as typed ("1:30", "90"), and distance in kilometres, as typed. Only shown for the types that use them. */
  duration: string;
  distance: string;
  done: boolean;
  warmup: boolean;
}

interface ExerciseDraft extends LoggerExercise {
  sets: SetDraft[];
}

interface Draft {
  exercises: ExerciseDraft[];
  notes: string;
  trackRpe: boolean;
}

const uid = () => crypto.randomUUID();
// Wall-clock reads live at module scope: components stay pure, and timers read the clock only in handlers/effects.
const nowMs = () => Date.now();
const blankSet = (): SetDraft => ({ id: uid(), weight: "", reps: "", rpe: "", duration: "", distance: "", done: false, warmup: false });

/** Accepts "62,5" as well as "62.5"; blank or junk becomes null. */
const parseNumber = (v: string): number | null => {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};
const firstInt = (v: string): number | null => {
  const m = /\d+/.exec(v);
  return m ? Number(m[0]) : null;
};

function initialDraft(data: LoggerData): Draft {
  const exercises: ExerciseDraft[] = data.exercises.map((e) => {
    const saved = data.saved.filter((s) => s.exerciseId === e.exerciseId).sort((a, b) => a.setNumber - b.setNumber);
    const sets: SetDraft[] =
      saved.length > 0
        ? saved.map((s) => ({ id: uid(), weight: s.weightKg === null ? "" : String(s.weightKg), reps: s.reps === null ? "" : String(s.reps), rpe: s.rpe === null ? "" : String(s.rpe), duration: s.durationSeconds === null ? "" : formatDuration(s.durationSeconds), distance: s.distanceM === null ? "" : String(s.distanceM / 1000), done: true, warmup: s.isWarmup }))
        : Array.from({ length: Math.max(1, e.targetSets) }, blankSet);
    return { ...e, sets };
  });
  return { exercises, notes: data.notes, trackRpe: data.exercises.some((e) => e.targetRpe !== null) };
}

const storageKey = (sessionId: string) => `fitnessapp:workout:${sessionId}`;

/** A refresh, a dropped connection or a locked phone must not lose sets (D-021): drafts live in local storage. */
function loadDraft(data: LoggerData): Draft {
  const fresh = initialDraft(data);
  try {
    const raw = localStorage.getItem(storageKey(data.sessionId));
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as { v?: number; draft?: Draft };
    if (parsed.v !== 1 || !parsed.draft || !Array.isArray(parsed.draft.exercises)) return fresh;
    // Keep the server's plan/last-session info but restore what the client typed.
    const restored = fresh.exercises.map((e) => {
      const saved = parsed.draft!.exercises.find((x) => x.key === e.key);
      // Drafts saved before time and distance existed have no such boxes: they read as empty ones.
      return saved ? { ...e, sets: saved.sets.map((x) => ({ ...blankSet(), ...x })) } : e;
    });
    const adHoc = parsed.draft.exercises
      .filter((x) => !fresh.exercises.some((e) => e.key === x.key))
      .map((x) => ({ ...x, exerciseType: x.exerciseType ?? ("weight_reps" as ExerciseType), sets: x.sets.map((y) => ({ ...blankSet(), ...y })) }));
    return { exercises: [...restored, ...adHoc], notes: parsed.draft.notes ?? "", trackRpe: parsed.draft.trackRpe ?? fresh.trackRpe };
  } catch {
    return fresh;
  }
}

function saveDraft(sessionId: string, draft: Draft) {
  try {
    localStorage.setItem(storageKey(sessionId), JSON.stringify({ v: 1, draft, savedAt: Date.now() }));
  } catch {
    // Storage can be full or blocked (private mode): the workout still works, it just isn't recoverable.
  }
}

function clearDraft(sessionId: string) {
  try {
    localStorage.removeItem(storageKey(sessionId));
  } catch {
    // ignore
  }
}

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function RestTimer({ endsAt, onAdjust, onStop }: { endsAt: number; onAdjust: (deltaMs: number) => void; onStop: () => void }) {
  const [now, setNow] = useState(nowMs);
  const buzzed = useRef(false);

  useEffect(() => {
    buzzed.current = false;
    const t = setInterval(() => setNow(nowMs()), 250);
    return () => clearInterval(t);
  }, [endsAt]);

  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    if (remaining === 0 && !buzzed.current) {
      buzzed.current = true;
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        // not supported
      }
    }
  }, [remaining]);

  return (
    <div
      role="timer"
      aria-live="off"
      className="fixed inset-x-0 z-40 mx-auto flex max-w-lg items-center gap-2 border-t bg-card px-4 py-2 shadow-lg"
      style={{ bottom: "calc(4rem + env(safe-area-inset-bottom))" }}
    >
      <TimerIcon className="size-5 text-primary" aria-hidden />
      <span className={cn("min-w-14 text-xl font-semibold tabular-nums", remaining === 0 && "text-primary")}>{remaining === 0 ? "Go!" : formatClock(remaining)}</span>
      <span className="flex-1 text-sm text-muted-foreground">Rest</span>
      <Button type="button" variant="outline" className="h-10" onClick={() => onAdjust(-15_000)} aria-label="15 seconds less">
        −15s
      </Button>
      <Button type="button" variant="outline" className="h-10" onClick={() => onAdjust(15_000)} aria-label="15 seconds more">
        +15s
      </Button>
      <Button type="button" className="h-10" onClick={onStop}>
        {remaining === 0 ? "Done" : "Skip"}
      </Button>
    </div>
  );
}

export function SetRow({
  index,
  set,
  type,
  placeholderWeight,
  placeholderReps,
  placeholderDuration,
  placeholderDistance,
  trackRpe,
  exerciseName,
  onChange,
  onToggleDone,
}: {
  index: number;
  set: SetDraft;
  type: ExerciseType;
  placeholderWeight: string;
  placeholderReps: string;
  placeholderDuration: string;
  placeholderDistance: string;
  trackRpe: boolean;
  exerciseName: string;
  onChange: (patch: Partial<SetDraft>) => void;
  onToggleDone: () => void;
}) {
  const cell = "h-12 px-2 text-center text-base tabular-nums";
  const spec = TYPE_SPECS[type];
  const label = `${exerciseName} set ${index + 1}`;
  const weightWords = spec.weightMeaning === "added" ? "added weight in kilograms" : spec.weightMeaning === "assistance" ? "assistance in kilograms" : "weight in kilograms";
  const boxes = spec.fields.length + (trackRpe && spec.fields.includes("reps") ? 1 : 0);
  return (
    <li className={cn("grid items-center gap-2", boxes === 1 ? "grid-cols-[2.25rem_1fr_3rem]" : boxes === 2 ? "grid-cols-[2.25rem_1fr_1fr_3rem]" : "grid-cols-[2.25rem_1fr_1fr_3.75rem_3rem]")}>
      <button
        type="button"
        onClick={() => onChange({ warmup: !set.warmup })}
        aria-pressed={set.warmup}
        aria-label={`Set ${index + 1} of ${exerciseName}${set.warmup ? ", warm-up" : ""}. Tap to ${set.warmup ? "mark as a working set" : "mark as a warm-up"}`}
        className={cn("flex h-12 items-center justify-center rounded-lg text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", set.warmup ? "bg-amber-500/20 text-amber-700 dark:text-amber-300" : "text-muted-foreground")}
      >
        {set.warmup ? "W" : index + 1}
      </button>
      {spec.fields.map((field) => {
        if (field === "weight") return <Input key={field} value={set.weight} onChange={(e) => onChange({ weight: e.target.value })} inputMode="decimal" placeholder={placeholderWeight || spec.weightLabel || "kg"} aria-label={`${label} ${weightWords}`} className={cell} />;
        if (field === "reps") return <Input key={field} value={set.reps} onChange={(e) => onChange({ reps: e.target.value })} inputMode="numeric" placeholder={placeholderReps || "reps"} aria-label={`${label} reps`} className={cell} />;
        if (field === "duration") return <Input key={field} value={set.duration} onChange={(e) => onChange({ duration: e.target.value })} inputMode="numeric" placeholder={placeholderDuration || "m:ss"} aria-label={`${label} time, minutes and seconds`} className={cell} />;
        return <Input key={field} value={set.distance} onChange={(e) => onChange({ distance: e.target.value })} inputMode="decimal" placeholder={placeholderDistance || "km"} aria-label={`${label} distance in kilometres`} className={cell} />;
      })}
      {trackRpe && spec.fields.includes("reps") ? <Input value={set.rpe} onChange={(e) => onChange({ rpe: e.target.value })} inputMode="decimal" placeholder="RPE" aria-label={`${label} RPE`} className={cell} /> : null}
      <Button
        type="button"
        onClick={onToggleDone}
        variant={set.done ? "default" : "outline"}
        aria-pressed={set.done}
        aria-label={`${set.done ? "Undo" : "Complete"} set ${index + 1} of ${exerciseName}`}
        className="h-12 w-12 p-0"
      >
        <CheckIcon className="size-6" aria-hidden />
      </Button>
    </li>
  );
}

function Celebration({ result, onContinue }: { result: FinishedWorkout; onContinue: () => void }) {
  const continueRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    continueRef.current?.focus(); // move focus into the dialog for keyboard and screen-reader users
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pr-title" className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur">
      <div className="grid w-full max-w-sm gap-5 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground motion-safe:animate-bounce">
          <TrophyIcon className="size-8" aria-hidden />
        </div>
        <div>
          <h2 id="pr-title" className="text-2xl font-semibold tracking-tight">
            {result.prs.length === 1 ? "New personal record!" : `${result.prs.length} new personal records!`}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Nice work. Your coach will see these too.</p>
        </div>
        <ul className="grid gap-2 text-left">
          {result.prs.map((p) => (
            <li key={`${p.exerciseId}-${p.type}`} className="rounded-xl border p-3">
              <p className="font-medium">{p.name}</p>
              <p className="text-sm text-muted-foreground">
                {describePr(p.type, p.value)}
                {p.previousValue !== null ? ` (was ${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(p.previousValue)}${p.type === "max_reps" ? "" : " kg"})` : ""}
              </p>
            </li>
          ))}
        </ul>
        <Button ref={continueRef} className="h-12 text-base" onClick={onContinue}>
          See my workout
        </Button>
      </div>
    </div>
  );
}

function DiscardButton({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(discardSession, idle);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Discard this workout? Nothing will be saved.")) e.preventDefault();
        else clearDraft(sessionId);
      }}
    >
      <input type="hidden" name="session_id" value={sessionId} />
      <FormMessage state={state} />
      <Button type="submit" variant="ghost" className="h-11 w-full text-destructive" disabled={pending}>
        Discard workout
      </Button>
    </form>
  );
}

export default function WorkoutLogger({ data }: { data: LoggerData }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => loadDraft(data));
  const [openKey, setOpenKey] = useState<string | null>(() => data.exercises[0]?.key ?? null);
  const [rest, setRest] = useState<{ endsAt: number } | null>(null);
  const [picker, setPicker] = useState(false);
  const [sheet, setSheet] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FinishedWorkout | null>(null);
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    if (!result) saveDraft(data.sessionId, draft);
  }, [draft, data.sessionId, result]);

  const update = useCallback((fn: (d: Draft) => void) => {
    setDraft((d) => {
      const copy = structuredClone(d);
      fn(copy);
      return copy;
    });
  }, []);

  const loggedSets = draft.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

  function toggleDone(ei: number, si: number, placeholders: { weight: string; reps: string; duration: string; distance: string }) {
    const ex = draft.exercises[ei];
    const becomingDone = !ex.sets[si].done;
    update((d) => {
      const s = d.exercises[ei].sets[si];
      s.done = !s.done;
      if (s.done) {
        // Tapping the tick accepts the suggestion shown in the grey placeholders.
        if (s.weight.trim() === "" && parseNumber(placeholders.weight) !== null) s.weight = placeholders.weight;
        if (s.reps.trim() === "" && firstInt(placeholders.reps) !== null) s.reps = String(firstInt(placeholders.reps));
        if (s.duration.trim() === "" && parseDuration(placeholders.duration) !== null) s.duration = placeholders.duration;
        if (s.distance.trim() === "" && parseNumber(placeholders.distance) !== null) s.distance = placeholders.distance;
      }
    });
    if (becomingDone && !ex.sets[si].warmup) {
      const seconds = ex.restSeconds ?? 90;
      if (seconds > 0) setRest({ endsAt: nowMs() + seconds * 1000 });
    }
  }

  function finish() {
    setError(null);
    const sets = draft.exercises.flatMap((e, position) =>
      e.sets
        .filter((s) => s.done)
        .map((s, i) => ({
          exercise_id: e.exerciseId,
          program_exercise_id: e.programExerciseId,
          position,
          set_number: i + 1,
          // Only the boxes this kind of exercise shows are sent; the others stay empty.
          reps: TYPE_SPECS[e.exerciseType].fields.includes("reps") && parseNumber(s.reps) !== null ? Math.round(parseNumber(s.reps) as number) : null,
          weight_kg: TYPE_SPECS[e.exerciseType].fields.includes("weight") ? parseNumber(s.weight) : null,
          rpe: draft.trackRpe && TYPE_SPECS[e.exerciseType].fields.includes("reps") ? parseNumber(s.rpe) : null,
          is_warmup: s.warmup,
          set_type: s.warmup ? ("warmup" as const) : ("normal" as const),
          duration_seconds: TYPE_SPECS[e.exerciseType].fields.includes("duration") ? parseDuration(s.duration) : null,
          distance_m: TYPE_SPECS[e.exerciseType].fields.includes("distance") ? parseKm(s.distance) : null,
          note: "",
        })),
    );
    if (sets.length === 0) {
      setError("Tick off at least one set before finishing.");
      return;
    }
    startSaving(async () => {
      const res = await finishWorkout({ session_id: data.sessionId, notes: draft.notes, sets });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      clearDraft(data.sessionId);
      if (res.data.prs.length > 0) {
        setResult(res.data);
      } else {
        toast.success("Workout saved. Nice work!");
        router.replace(`/client/train/session/${data.sessionId}`);
        router.refresh();
      }
    });
  }

  const pickerList = useMemo<PickerExercise[]>(() => data.catalog.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, exercise_type: e.exercise_type, aliases: e.aliases, source: e.source, owner_coach_id: e.source === "coach" ? "coach" : null })), [data.catalog]);

  function addExercise(id: string) {
    const info = data.catalog.find((e) => e.id === id);
    if (!info) return;
    const key = `adhoc-${id}-${uid().slice(0, 4)}`;
    update((d) => {
      d.exercises.push({
        key,
        exerciseId: id,
        name: info.name,
        equipment: info.equipment,
        exerciseType: info.exercise_type,
        programExerciseId: null,
        targetSets: 3,
        targetReps: "",
        targetLoadKg: null,
        targetRpe: null,
        restSeconds: 90,
        notes: "",
        cues: info.cues,
        videoUrl: info.videoUrl,
        last: null,
        sets: [blankSet(), blankSet(), blankSet()],
      });
    });
    setOpenKey(key);
    setPicker(false);
  }

  return (
    <div className="grid gap-4 pb-24">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{data.title}</h1>
        <p className="text-sm text-muted-foreground">
          {loggedSets} {loggedSets === 1 ? "set" : "sets"} logged · saved on this device as you go
        </p>
      </div>

      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={draft.trackRpe} onChange={(e) => update((d) => void (d.trackRpe = e.target.checked))} />
        Track RPE (how hard it felt, 1-10)
      </label>

      {draft.exercises.length === 0 ? (
        <Alert>
          <AlertDescription>This is an empty workout. Add the first exercise to get going.</AlertDescription>
        </Alert>
      ) : null}

      <ol className="grid gap-3">
        {draft.exercises.map((ex, ei) => {
          const open = openKey === ex.key;
          const doneCount = ex.sets.filter((s) => s.done).length;
          const lastSummary = ex.last ? summariseLast(ex.last, ex.exerciseType) : "";
          const lastWorking = ex.last ? ex.last.sets.filter((s) => !s.isWarmup) : [];
          return (
            <li key={ex.key} className="rounded-2xl border bg-card">
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : ex.key)}
                aria-expanded={open}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{ex.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {ex.targetReps ? `${ex.targetSets} × ${ex.targetReps}` : `${ex.sets.length} sets`}
                    {ex.targetLoadKg ? ` @ ${ex.targetLoadKg} kg` : ""}
                    {ex.targetRpe ? ` · RPE ${ex.targetRpe}` : ""}
                  </p>
                </div>
                <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium tabular-nums", doneCount > 0 && doneCount >= ex.sets.length ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {doneCount}/{ex.sets.length}
                </span>
                <ChevronDownIcon className={cn("size-5 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
              </button>

              {open ? (
                <div className="grid gap-3 border-t px-4 pb-4 pt-3">
                  <Button type="button" variant="ghost" size="sm" className="w-fit -ml-2" onClick={() => setSheet({ id: ex.exerciseId, name: ex.name })}>
                    About {ex.name}: steps, history and records
                  </Button>
                  {ex.notes ? <p className="rounded-lg bg-muted p-3 text-sm">{ex.notes}</p> : null}
                  {ex.cues || ex.videoUrl ? (
                    <div className="grid gap-1.5 rounded-lg border p-3 text-sm">
                      <p className="text-xs font-medium text-muted-foreground">How to</p>
                      {ex.cues ? <p className="whitespace-pre-line">{ex.cues}</p> : null}
                      {ex.videoUrl ? (
                        <a href={ex.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 font-medium underline underline-offset-4">
                          <PlayCircleIcon className="size-4" aria-hidden /> Watch a demo
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                  {lastSummary ? (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">Last time:</span> {lastSummary}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">First time logging this one.</p>
                  )}

                  <ul className="grid gap-2" aria-label={`${ex.name} sets`}>
                    {ex.sets.map((s, si) => {
                      const last = lastWorking[si] ?? lastWorking[lastWorking.length - 1];
                      const placeholderWeight = last?.weightKg ? String(last.weightKg) : ex.targetLoadKg ? String(ex.targetLoadKg) : "";
                      const placeholderReps = last?.reps != null ? String(last.reps) : ex.targetReps;
                      // For a timed exercise the plan's "reps" box holds the time ("45", "1:00"); the last session's own values win.
                      const placeholderDuration = last?.durationSeconds ? formatDuration(last.durationSeconds) : parseDuration(ex.targetReps) !== null && TYPE_SPECS[ex.exerciseType].fields.includes("duration") ? ex.targetReps : "";
                      const placeholderDistance = last?.distanceM ? String(last.distanceM / 1000) : "";
                      return (
                        <SetRow
                          key={s.id}
                          index={si}
                          set={s}
                          type={ex.exerciseType}
                          trackRpe={draft.trackRpe}
                          exerciseName={ex.name}
                          placeholderWeight={placeholderWeight}
                          placeholderReps={placeholderReps}
                          placeholderDuration={placeholderDuration}
                          placeholderDistance={placeholderDistance}
                          onChange={(patch) => update((d) => void Object.assign(d.exercises[ei].sets[si], patch))}
                          onToggleDone={() => toggleDone(ei, si, { weight: placeholderWeight, reps: placeholderReps, duration: placeholderDuration, distance: placeholderDistance })}
                        />
                      );
                    })}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>A rest timer starts when you tick a set ({ex.restSeconds ?? 90}s for this one).</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRest({ endsAt: nowMs() + (ex.restSeconds ?? 90) * 1000 })}>
                      <TimerIcon aria-hidden /> Start rest now
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 flex-1"
                      onClick={() =>
                        update((d) => {
                          const sets = d.exercises[ei].sets;
                          const prev = sets[sets.length - 1];
                          sets.push({ ...blankSet(), weight: prev?.weight ?? "", reps: prev?.reps ?? "" });
                        })
                      }
                    >
                      <PlusIcon aria-hidden /> Add set
                    </Button>
                    <Button type="button" variant="outline" className="h-11" disabled={ex.sets.length <= 1} onClick={() => update((d) => void d.exercises[ei].sets.pop())} aria-label={`Remove last set of ${ex.name}`}>
                      <MinusIcon aria-hidden />
                    </Button>
                    {ex.programExerciseId === null || doneCount === 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11"
                        onClick={() => {
                          if (doneCount > 0 && !window.confirm(`Remove ${ex.name} and its logged sets?`)) return;
                          update((d) => void d.exercises.splice(ei, 1));
                        }}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Button type="button" variant="outline" className="h-12 text-base" onClick={() => setPicker(true)}>
        <PlusIcon aria-hidden /> Add exercise
      </Button>

      <div className="grid gap-1.5">
        <label htmlFor="workout-notes" className="text-sm font-medium">
          How did it go? (optional)
        </label>
        <Textarea id="workout-notes" rows={3} maxLength={2000} value={draft.notes} onChange={(e) => update((d) => void (d.notes = e.target.value))} className="text-base" placeholder="Energy, niggles, anything your coach should know" />
      </div>

      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="button" className="h-14 text-base" onClick={finish} disabled={saving} aria-busy={saving}>
        {saving ? <Loader2Icon className="animate-spin" aria-hidden /> : <CheckIcon aria-hidden />} Finish workout
      </Button>
      <DiscardButton sessionId={data.sessionId} />

      {rest ? (
        <RestTimer
          endsAt={rest.endsAt}
          onAdjust={(delta) => setRest((r) => (r ? { endsAt: Math.max(nowMs(), r.endsAt + delta) } : r))}
          onStop={() => setRest(null)}
        />
      ) : null}

      <ExercisePicker
        open={picker}
        onOpenChange={setPicker}
        exercises={pickerList}
        recentIds={data.recentExerciseIds}
        favouriteIds={data.favouriteExerciseIds}
        role="client"
        coachName={data.coachName}
        onPick={(e) => addExercise(e.id)}
      />
      <ExerciseSheet exerciseId={sheet?.id ?? null} name={sheet?.name} open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} />

      {result ? (
        <Celebration
          result={result}
          onContinue={() => {
            router.replace(`/client/train/session/${data.sessionId}`);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
