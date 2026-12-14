"use client";

import { plural } from "@/lib/format/plural";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, InfoIcon, Loader2Icon, PlayCircleIcon, PlusIcon, RefreshCwIcon, SkipForwardIcon, TimerIcon, TrophyIcon, UndoIcon, WeightIcon, WifiOffIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Confetti } from "@/components/ds/confetti";
import { FormMessage } from "@/components/shared/form-fields";
import { AnswerSheet } from "@/components/client/requests/answer-panel";
import { ReadinessCard } from "@/components/client/workout/readiness-card";
import { FinishRequests, RequestChecklist, RequestPromptCard } from "@/components/client/requests/prompt-card";
import { useWorkoutRequests } from "@/components/client/requests/use-workout-requests";
import { ExercisePicker, type PickerExercise } from "@/components/training/exercise-picker";
import { ExerciseSheet } from "@/components/training/exercise-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { discardSession, finishWorkout, getExerciseHistory, type FinishedWorkout } from "@/lib/actions/workouts";
import type { Readiness } from "@/lib/readiness/spec";
import type { ClientRequest } from "@/lib/requests/rules";
import { idle, type ActionState } from "@/lib/actions/action-state";
import type { LoggerData } from "@/lib/data/training";
import type { SessionMediaView } from "@/lib/data/session-media";
import { blankSet, draftExerciseNotes, draftStats, draftToSaveSets, describePrevious, effectiveRest, firstInt, initialDraft, mergeDraft, parseNumber, previousToDraft, rowSuggestion, type Draft, type ExerciseDraft, type SetDraft } from "@/lib/training/draft";
import { formatDMY } from "@/lib/format/au";
import { TYPE_SPECS, parseDuration } from "@/lib/training/exercise-types";
import { summariseLast } from "@/lib/training/last-session";
import { describePr } from "@/lib/training/pr";
import { livePrCheck, livePrMessage, type LivePr } from "@/lib/training/pr-live";
import { muscleVolume, sessionTotals, workoutSeconds } from "@/lib/training/session-stats";
import { cn } from "@/lib/utils";
import { beep, primeAudio } from "./workout/audio";
import { WorkoutClock, clockText } from "./workout/clock";
import { FinishSheet } from "./workout/finish-sheet";
import { AttachMedia, MediaGallery, MediaQueueList } from "./workout/media-ui";
import { PlateSheet } from "./workout/plate-sheet";
import { readPrefs, writePrefs, type WorkoutPrefs } from "./workout/prefs";
import { SetRow, SetTableHeader } from "./workout/set-row";
import { useMediaQueue } from "./workout/use-media-queue";
import { useWakeLock } from "./workout/wake-lock";
import { useConfirm, useConfirmSubmit } from "@/components/shared/confirm";

export { SetRow };

// Wall-clock reads live at module scope: components stay pure, and timers read the clock only in handlers/effects.
const nowMs = () => Date.now();
const shortId = () => crypto.randomUUID().slice(0, 6);

const storageKey = (sessionId: string) => `fitnessapp:workout:${sessionId}`;
const outboxKey = (sessionId: string) => `fitnessapp:workout-outbox:${sessionId}`;

/** A refresh, a dropped connection or a locked phone must not lose sets (D-021): drafts live in local storage. */
function loadDraft(data: LoggerData): Draft {
  const fresh = initialDraft(data);
  try {
    const raw = localStorage.getItem(storageKey(data.sessionId));
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as { v?: number; draft?: Partial<Draft> };
    if ((parsed.v !== 1 && parsed.v !== 2) || !parsed.draft) return fresh;
    return mergeDraft(fresh, parsed.draft);
  } catch {
    return fresh;
  }
}

function saveDraft(sessionId: string, draft: Draft) {
  try {
    localStorage.setItem(storageKey(sessionId), JSON.stringify({ v: 2, draft, savedAt: Date.now() }));
  } catch {
    // Storage can be full or blocked (private mode): the workout still works, it just isn't recoverable.
  }
}

function clearDraft(sessionId: string) {
  try {
    localStorage.removeItem(storageKey(sessionId));
    localStorage.removeItem(outboxKey(sessionId));
  } catch {
    // ignore
  }
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

function RestTimer({ endsAt, prefs, onAdjust, onStop }: { endsAt: number; prefs: WorkoutPrefs; onAdjust: (deltaMs: number) => void; onStop: () => void }) {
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
        if (prefs.vibrate) navigator.vibrate?.([200, 100, 200]);
      } catch {
        // not supported
      }
      if (prefs.sound) beep();
    }
  }, [remaining, prefs.vibrate, prefs.sound]);

  return (
    <div role="timer" aria-live="off" className="fixed inset-x-0 z-40 mx-auto flex max-w-lg items-center gap-2 border-t bg-card px-4 py-2 shadow-pop" style={{ bottom: "calc(var(--bottom-nav-h, 4.5rem) + 1rem + env(safe-area-inset-bottom))" }}>
      <TimerIcon className="size-5 text-primary" aria-hidden />
      <span className={cn("min-w-14 text-xl font-semibold tabular-nums", remaining === 0 && "text-primary")}>{remaining === 0 ? "Go!" : clockText(remaining)}</span>
      <span className="flex-1 text-sm text-muted-foreground">Rest</span>
      <Button type="button" variant="outline" className="h-11" onClick={() => onAdjust(-15_000)} aria-label="−15s, 15 seconds less">
        −15s
      </Button>
      <Button type="button" variant="outline" className="h-11" onClick={() => onAdjust(15_000)} aria-label="+15s, 15 seconds more">
        +15s
      </Button>
      <Button type="button" className="h-11" onClick={onStop}>
        {remaining === 0 ? "Done" : "Skip"}
      </Button>
    </div>
  );
}

function Celebration({ result, onContinue }: { result: FinishedWorkout; onContinue: () => void }) {
  const continueRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    continueRef.current?.focus(); // move focus into the dialog for keyboard and screen-reader users
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pr-title" className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4 backdrop-blur">
      <Confetti />
      <div className="grid w-full max-w-sm gap-5 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground motion-safe:animate-pop">
          <TrophyIcon className="size-8" aria-hidden />
        </div>
        <div>
          <h2 id="pr-title" className="text-title">
            {result.prs.length === 1 ? "New personal best!" : `${result.prs.length} new personal bests!`}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Nice work. Your coach will see these too.</p>
        </div>
        <ul className="grid gap-2 text-left">
          {result.prs.map((p) => (
            <li key={`${p.exerciseId}-${p.type}`} className="rounded-xl border p-3">
              <p className="font-medium">{p.name}</p>
              <p className="text-sm text-muted-foreground">
                {describePr(p.type, p.value)}
                {p.previousValue !== null ? ` (was ${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(p.previousValue)}${p.type === "max_reps" || p.type === "max_duration" || p.type === "max_distance" ? "" : " kg"})` : ""}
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
  const askThenSubmit = useConfirmSubmit();
  return (
    <form action={action}>
      <input type="hidden" name="session_id" value={sessionId} />
      <FormMessage state={state} />
      <Button
        type="submit"
        variant="ghost"
        className="h-11 w-full text-destructive"
        disabled={pending}
        onClick={(e) => void askThenSubmit(e, { title: "Discard this workout?", description: "Nothing will be saved.", confirmLabel: "Discard" }, () => clearDraft(sessionId))}
      >
        Discard workout
      </Button>
    </form>
  );
}

interface SavePayload {
  session_id: string;
  notes: string;
  title: string;
  description: string;
  exercise_notes: ReturnType<typeof draftExerciseNotes>;
  sets: ReturnType<typeof draftToSaveSets>;
}

export default function WorkoutLogger({ data, media, requests, shownCounts, timeZone, readiness }: { data: LoggerData; media: SessionMediaView[]; requests: ClientRequest[]; shownCounts: Record<string, number>; timeZone: string; readiness: Readiness | null }) {
  const router = useRouter();
  const online = useOnline();
  const [draft, setDraft] = useState<Draft>(() => loadDraft(data));
  const [openKey, setOpenKey] = useState<string | null>(() => data.exercises[0]?.key ?? null);
  const [rest, setRest] = useState<{ endsAt: number } | null>(null);
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "replace"; key: string } | null>(null);
  const [sheet, setSheet] = useState<{ id: string; name: string } | null>(null);
  const [plates, setPlates] = useState<{ kg: number | null } | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FinishedWorkout | null>(null);
  const [saving, startSaving] = useTransition();
  const confirm = useConfirm();
  const [prefs, setPrefs] = useState<WorkoutPrefs>(readPrefs);
  const [livePrs, setLivePrs] = useState<{ name: string; pr: LivePr }[]>([]);
  const [celebrate, setCelebrate] = useState<{ key: number; title: string; detail: string } | null>(null);
  const [outbox, setOutbox] = useState<SavePayload | null>(() => {
    try {
      const raw = localStorage.getItem(outboxKey(data.sessionId));
      return raw ? (JSON.parse(raw) as SavePayload) : null;
    } catch {
      return null;
    }
  });
  const mediaQueue = useMediaQueue(data.sessionId, () => router.refresh());
  // What the coach has asked for, brought up gently (see lib/requests/rules.ts). None of it can stop a set or the finish.
  const req = useWorkoutRequests({ requests, shownInitial: shownCounts, sessionId: data.sessionId, timeZone, firstExerciseId: data.exercises[0]?.exerciseId ?? null });
  // A lift added on the fly (or swapped in) has no history from the page, so look it up: last time per set, and the records to beat.
  const [lookingUp, setLookingUp] = useState<string[]>(() => draft.exercises.filter((ex) => ex.programExerciseId === null && ex.last === null && Object.keys(ex.priorBests).length === 0).map((ex) => ex.key));
  const fetchHistory = useCallback(
    async (key: string, exerciseId: string, sets: number) => {
      try {
        const res = await getExerciseHistory({ session_id: data.sessionId, exercise_id: exerciseId, sets });
        if (!res.ok) return;
        update((d) => {
          const ex = d.exercises.find((x) => x.key === key);
          if (!ex || ex.exerciseId !== exerciseId) return;
          ex.last = res.data.last;
          ex.priorBests = res.data.priorBests;
        });
      } finally {
        setLookingUp((k) => k.filter((x) => x !== key));
      }
    },
    // `update` is stable; the session never changes while the screen is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sessionId],
  );
  const loadHistory = (key: string, exerciseId: string, sets: number) => {
    setLookingUp((k) => [...k, key]);
    void fetchHistory(key, exerciseId, sets);
  };
  // Drafts saved before this existed can hold on-the-fly lifts with no history: fill them in once.
  useEffect(() => {
    for (const ex of draft.exercises) if (ex.programExerciseId === null && ex.last === null && Object.keys(ex.priorBests).length === 0) void fetchHistory(ex.key, ex.exerciseId, ex.sets.length);
    // once, when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openFinish = () => {
    req.bringAt("finish", null, draft.exercises.filter((x) => x.sets.some((y) => y.done)).map((x) => x.exerciseId));
    setFinishOpen(true);
  };
  const openExercise = (key: string | null, exerciseId?: string) => {
    setOpenKey(key);
    if (key && exerciseId) req.bringAt("enter_exercise", exerciseId);
  };
  const wakeLockState = useWakeLock(prefs.wakeLock);

  useEffect(() => {
    if (!result) saveDraft(data.sessionId, draft);
  }, [draft, data.sessionId, result]);

  useEffect(() => {
    if (!celebrate) return;
    const t = setTimeout(() => setCelebrate(null), 5000);
    return () => clearTimeout(t);
  }, [celebrate]);

  const update = useCallback((fn: (d: Draft) => void) => {
    setDraft((d) => {
      const copy = structuredClone(d);
      fn(copy);
      return copy;
    });
  }, []);

  const changePrefs = (p: WorkoutPrefs) => {
    setPrefs(p);
    writePrefs(p);
  };

  const names = useMemo(() => Object.fromEntries(draft.exercises.map((e) => [e.exerciseId, e.name])), [draft.exercises]);
  const loggedSets = draft.exercises.reduce((n, e) => n + (e.skipped ? 0 : e.sets.filter((s) => s.done).length), 0);
  const stats = useMemo(() => {
    const { sets, exercises } = draftStats(draft);
    return { totals: sessionTotals(sets, exercises), muscles: muscleVolume(sets, exercises) };
  }, [draft]);

  // --- ticking a set ----------------------------------------------------------------------------------------------
  function tickSet(ei: number, si: number, placeholders: { weight: string; reps: string; duration: string; distance: string }) {
    const ex = draft.exercises[ei];
    const before = ex.sets[si];
    const becomingDone = !before.done;
    // Tapping the tick accepts the suggestion shown in the grey placeholders.
    const next: SetDraft = { ...before, done: becomingDone };
    if (becomingDone) {
      if (next.weight.trim() === "" && parseNumber(placeholders.weight) !== null) next.weight = placeholders.weight;
      if (next.reps.trim() === "" && firstInt(placeholders.reps) !== null) next.reps = String(firstInt(placeholders.reps));
      if (next.duration.trim() === "" && parseDuration(placeholders.duration) !== null) next.duration = placeholders.duration;
      if (next.distance.trim() === "" && parseNumber(placeholders.distance) !== null) next.distance = placeholders.distance;
    }
    update((d) => void (d.exercises[ei].sets[si] = next));
    if (!becomingDone) return;

    primeAudio();
    const asTicked = (s: SetDraft) => ({ weightKg: parseNumber(s.weight), reps: parseNumber(s.reps), durationSeconds: parseDuration(s.duration), distanceM: parseNumber(s.distance) === null ? null : (parseNumber(s.distance) as number) * 1000, isWarmup: s.setType === "warmup" });
    const prs = livePrCheck({ type: ex.exerciseType, prior: ex.priorBests, earlier: ex.sets.filter((s, i) => i !== si && s.done).map(asTicked), set: asTicked(next) });
    const message = livePrMessage(prs);
    if (message) {
      setCelebrate({ key: nowMs(), ...message });
      setLivePrs((all) => [...all.filter((a) => !(a.name === ex.name && prs.some((p) => p.type === a.pr.type))), ...prs.map((pr) => ({ name: ex.name, pr }))]);
      try {
        if (prefs.vibrate) navigator.vibrate?.(60);
      } catch {
        // not supported
      }
    }
    if (next.setType === "warmup") return;
    // A natural pause: a gentle reminder about anything the coach asked for on this lift (capped, and quiet in quiet hours).
    req.bringAt("after_set", ex.exerciseId);
    if (ex.sets.every((x, i) => (i === si ? true : x.done))) req.bringAt("after_exercise", ex.exerciseId);

    // A superset is done in turn: after one exercise go to the next in its group; rest only when the round is finished.
    const group = ex.supersetGroup;
    const following = group ? draft.exercises.slice(ei + 1).find((x) => x.supersetGroup === group && !x.skipped) : undefined;
    if (following) {
      openExercise(following.key, following.exerciseId);
      toast(`Superset: ${following.name} next`);
      return;
    }
    const seconds = effectiveRest(ex);
    if (seconds > 0) setRest({ endsAt: nowMs() + seconds * 1000 });
  }

  // --- the list of exercises --------------------------------------------------------------------------------------
  function addExercise(e: PickerExercise) {
    const info = data.catalog.find((c) => c.id === e.id);
    const key = `adhoc-${e.id}-${shortId()}`;
    update((d) => {
      d.exercises.push({
        key,
        exerciseId: e.id,
        name: e.name,
        equipment: e.equipment as ExerciseDraft["equipment"],
        exerciseType: e.exercise_type,
        muscleGroup: e.muscle_group,
        programExerciseId: null,
        targetSets: 3,
        targetReps: "",
        targetLoadKg: null,
        targetRpe: null,
        restSeconds: 90,
        notes: "",
        supersetGroup: null,
        priorBests: {},
        sessionNote: "",
        skipped: false,
        cues: info?.cues ?? "",
        videoUrl: info?.videoUrl ?? null,
        last: null,
        restOverride: null,
        sets: [blankSet(), blankSet(), blankSet()],
      });
    });
    openExercise(key, e.id);
    loadHistory(key, e.id, 3);
  }

  function replaceExercise(key: string, e: PickerExercise) {
    const info = data.catalog.find((c) => c.id === e.id);
    const rows = draft.exercises.find((x) => x.key === key)?.sets.length ?? 3;
    update((d) => {
      const ex = d.exercises.find((x) => x.key === key);
      if (!ex) return;
      Object.assign(ex, { exerciseId: e.id, name: e.name, equipment: e.equipment, exerciseType: e.exercise_type, muscleGroup: e.muscle_group, programExerciseId: null, priorBests: {}, last: null, cues: info?.cues ?? "", videoUrl: info?.videoUrl ?? null, sets: ex.sets.map(() => blankSet()) });
    });
    toast.success(`Swapped for ${e.name}`);
    loadHistory(key, e.id, rows);
  }

  const move = (ei: number, delta: number) =>
    update((d) => {
      const to = ei + delta;
      if (to < 0 || to >= d.exercises.length) return;
      [d.exercises[ei], d.exercises[to]] = [d.exercises[to], d.exercises[ei]];
    });

  // --- saving ----------------------------------------------------------------------------------------------------
  const payload = (): SavePayload => ({ session_id: data.sessionId, notes: draft.notes, title: draft.title, description: draft.description, exercise_notes: draftExerciseNotes(draft), sets: draftToSaveSets(draft) });

  const send = useCallback(
    (body: SavePayload) =>
      startSaving(async () => {
        try {
          const res = await finishWorkout(body);
          if (!res.ok) {
            setError(res.message);
            return;
          }
          clearDraft(data.sessionId);
          setOutbox(null);
          setFinishOpen(false);
          if (res.data.prs.length > 0) setResult(res.data);
          else {
            toast.success("Workout saved. Nice work!");
            router.replace(`/client/train/session/${data.sessionId}`);
            router.refresh();
          }
        } catch {
          // No connection (or the server was unreachable): keep everything on the phone and send it when we can.
          try {
            localStorage.setItem(outboxKey(data.sessionId), JSON.stringify(body));
          } catch {
            // can't store: the draft is still saved as you go
          }
          setOutbox(body);
          setFinishOpen(false);
          setError(null);
        }
      }),
    [data.sessionId, router],
  );

  function save() {
    setError(null);
    const body = payload();
    if (body.sets.length === 0) {
      setError("Tick off at least one set before finishing.");
      return;
    }
    if (!navigator.onLine) {
      try {
        localStorage.setItem(outboxKey(data.sessionId), JSON.stringify(body));
      } catch {
        // ignore
      }
      setOutbox(body);
      setFinishOpen(false);
      return;
    }
    send(body);
  }

  // A workout finished with no signal is sent as soon as the connection is back (or the page is opened again).
  useEffect(() => {
    if (outbox && online && !saving) send(outbox);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the connection or the waiting workout changes
  }, [online, outbox]);

  const pickerList = useMemo<PickerExercise[]>(
    () => data.catalog.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, exercise_type: e.exercise_type, aliases: e.aliases, source: e.source, popular: e.popular, owner_coach_id: e.source === "coach" ? "coach" : null })),
    [data.catalog],
  );

  const elapsed = workoutSeconds(data.startedAt, new Date(nowMs()));

  return (
    <div className={cn("grid gap-4", rest ? "pb-48" : "pb-32")}>
      <WorkoutClock startedAt={data.startedAt} prefs={prefs} onPrefs={changePrefs} wakeLockState={wakeLockState} onFinish={data.completed ? undefined : openFinish} canFinish={loggedSets > 0} />

      <div>
        <h1 className="text-title">{draft.title || data.title}</h1>
        <p className="text-sm text-muted-foreground">
          {loggedSets} {loggedSets === 1 ? "set" : "sets"} logged · saved on this device as you go
        </p>
        {data.repeatOfTitle ? <p className="text-caption text-muted-foreground">Repeating {data.repeatOfTitle}. Last time&apos;s weights are your starting point.</p> : null}
        {data.completed ? <p className="text-caption text-muted-foreground">Editing a finished workout. Save to update it.</p> : null}
      </div>

      {data.completed ? null : <ReadinessCard initial={readiness} />}

      {req.cardsAt("start").map((r) => (
        <RequestPromptCard key={r.id} request={r} coachName={data.coachName} lead={`${data.coachName.split(/\s+/)[0]} asked`} onNow={() => req.answer(r)} onLater={() => req.later(r.id)} onNotToday={() => req.silence(r.id)} />
      ))}

      {!online ? (
        <Alert role="status">
          <WifiOffIcon aria-hidden />
          <AlertDescription>No signal. Keep going: everything is saved on this phone and will sync when you&apos;re back online.</AlertDescription>
        </Alert>
      ) : null}
      {outbox ? (
        <Alert role="status">
          <RefreshCwIcon aria-hidden />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Your finished workout is saved on this phone and will be sent as soon as you&apos;re online.</span>
            <Button type="button" size="sm" variant="outline" disabled={!online || saving} onClick={() => send(outbox)}>
              Send now
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {celebrate ? (
        <div role="status" aria-live="polite" className="sticky z-20 flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-raised motion-safe:animate-pop" style={{ top: "calc(7rem + env(safe-area-inset-top))" }}>
          <Confetti key={celebrate.key} />
          <TrophyIcon className="size-6 shrink-0" aria-hidden />
          <div className="grid">
            <span className="text-body font-semibold">{celebrate.title}</span>
            <span className="text-caption opacity-90">{celebrate.detail}</span>
          </div>
        </div>
      ) : null}

      <label htmlFor="track-rpe" className="flex items-center gap-3 text-sm">
        <input id="track-rpe" type="checkbox" className="size-5" checked={draft.trackRpe} onChange={(e) => update((d) => void (d.trackRpe = e.target.checked))} />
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
          const spec = TYPE_SPECS[ex.exerciseType];
          const lastSummary = ex.last ? summariseLast(ex.last, ex.exerciseType) : "";
          const lastWorking = ex.last ? ex.last.sets.filter((s) => !s.isWarmup) : [];
          const suggestions = ex.sets.map((_, si) => rowSuggestion(ex, lastWorking[si]));
          const rest = effectiveRest(ex);
          return (
            <li key={ex.key} className={cn("rounded-2xl border bg-card", ex.skipped && "opacity-70")}>
              {ex.supersetGroup ? <p className="px-4 pt-2 text-micro font-semibold uppercase text-brand-soft-foreground">Superset {ex.supersetGroup}</p> : null}
              <div className="flex min-h-14 items-center gap-1 px-2">
                <button type="button" onClick={() => setSheet({ id: ex.exerciseId, name: ex.name })} className="min-w-0 flex-1 rounded-xl px-2 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="block truncate font-semibold">{ex.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {ex.skipped ? "Skipped" : ex.targetReps ? `${ex.targetSets} × ${ex.targetReps}` : `${plural(ex.sets.length, "set")}`}
                    {ex.targetLoadKg && !ex.skipped ? ` @ ${ex.targetLoadKg} kg` : ""}
                    {ex.targetRpe && !ex.skipped ? ` · RPE ${ex.targetRpe}` : ""}
                  </span>
                  {ex.notes && !open ? <span className="mt-0.5 block truncate text-xs italic text-muted-foreground">Coach: {ex.notes}</span> : null}
                  <span className="sr-only">. Opens the exercise details.</span>
                </button>
                <button type="button" onClick={() => openExercise(open ? null : ex.key, ex.exerciseId)} aria-expanded={open} className="flex min-h-11 items-center gap-2 rounded-xl px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="sr-only">{open ? "Collapse" : "Expand"} {ex.name}, sets done </span>
                  <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium tabular-nums", doneCount > 0 && doneCount >= ex.sets.length ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    {doneCount}/{ex.sets.length}
                  </span>
                  <ChevronDownIcon className={cn("size-5 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
                </button>
              </div>

              {open ? (
                <div className="grid gap-3 border-t px-4 pb-4 pt-3">
                  {req.cardsAt(ex.exerciseId).map((r) => (
                    <RequestPromptCard key={r.id} request={r} coachName={data.coachName} lead={`${data.coachName.split(/\s+/)[0]} asked for this lift`} onNow={() => req.answer(r)} onLater={() => req.later(r.id)} onNotToday={() => req.silence(r.id)} />
                  ))}
                  {ex.notes ? (
                    <p className="rounded-lg bg-brand-soft p-3 text-sm text-brand-soft-foreground">
                      <span className="font-semibold">From your coach: </span>
                      {ex.notes}
                    </p>
                  ) : null}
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
                  <Button type="button" variant="ghost" size="sm" className="-ml-2 w-fit" onClick={() => setSheet({ id: ex.exerciseId, name: ex.name })}>
                    <InfoIcon aria-hidden /> Steps, history and records
                  </Button>

                  {ex.skipped ? (
                    <Button type="button" variant="outline" className="h-11" onClick={() => update((d) => void (d.exercises[ei].skipped = false))}>
                      <UndoIcon aria-hidden /> Put {ex.name} back in
                    </Button>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {lastSummary ? (
                          <>
                            {/* When a newer session did fewer sets, say which one these numbers are from. */}
                            <span className="font-medium text-foreground">{ex.last?.passedOver ? `Last time with ${plural(lastWorking.length, "set")} (${formatDMY(ex.last.performedOn)}):` : "Last time:"}</span> {lastSummary}
                          </>
                        ) : lookingUp.includes(ex.key) ? (
                          "Looking up last time…"
                        ) : (
                          "First time logging this one."
                        )}
                      </p>

                      <div className="grid gap-2">
                        <SetTableHeader type={ex.exerciseType} trackRpe={draft.trackRpe} />
                        <ul className="grid gap-2" aria-label={`${ex.name} sets`}>
                          {ex.sets.map((s, si) => {
                            const previousSet = lastWorking[si];
                            const hint = suggestions[si];
                            return (
                              <SetRow
                                key={s.id}
                                index={si}
                                set={s}
                                type={ex.exerciseType}
                                previous={describePrevious(ex.exerciseType, previousSet, true)}
                                onUsePrevious={previousSet ? () => update((d) => void Object.assign(d.exercises[ei].sets[si], previousToDraft(ex.exerciseType, previousSet))) : undefined}
                                trackRpe={draft.trackRpe}
                                exerciseName={ex.name}
                                placeholderWeight={hint.weight}
                                placeholderReps={hint.reps}
                                placeholderDuration={hint.duration}
                                placeholderDistance={hint.distance}
                                onChange={(patch) => update((d) => void Object.assign(d.exercises[ei].sets[si], patch))}
                                onToggleDone={() => tickSet(ei, si, hint)}
                              />
                            );
                          })}
                        </ul>
                        {suggestions.some((h, si) => !ex.sets[si].done && (h.weight || h.reps || h.duration || h.distance)) ? <p className="text-xs text-muted-foreground">Grey numbers are suggestions. Ticking a set uses them.</p> : null}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          Rest {rest}s{ex.restOverride !== null ? " (yours)" : ex.restSeconds ? " (your coach's)" : ""}
                          <Button type="button" variant="ghost" size="icon-sm" aria-label="15 seconds less rest for this exercise" onClick={() => update((d) => void (d.exercises[ei].restOverride = Math.max(0, rest - 15)))}>
                            −
                          </Button>
                          <Button type="button" variant="ghost" size="icon-sm" aria-label="15 seconds more rest for this exercise" onClick={() => update((d) => void (d.exercises[ei].restOverride = Math.min(600, rest + 15)))}>
                            +
                          </Button>
                        </span>
                        <span className="flex gap-1">
                          {spec.weightMeaning === "load" ? (
                            <Button type="button" variant="ghost" size="sm" onClick={() => setPlates({ kg: parseNumber(ex.sets.find((x) => !x.done && x.weight.trim() !== "")?.weight ?? ex.sets.find((x) => x.weight.trim() !== "")?.weight ?? "") ?? (ex.targetLoadKg ?? ex.last?.sets.find((x) => !x.isWarmup)?.weightKg ?? null) })}>
                              <WeightIcon aria-hidden /> Plates
                            </Button>
                          ) : null}
                          <Button type="button" variant="ghost" size="sm" onClick={() => setRest({ endsAt: nowMs() + rest * 1000 })}>
                            <TimerIcon aria-hidden /> Start rest now
                          </Button>
                        </span>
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
                              sets.push({ ...blankSet(), weight: prev?.weight ?? "", reps: prev?.reps ?? "", duration: prev?.duration ?? "", distance: prev?.distance ?? "" });
                            })
                          }
                        >
                          <PlusIcon aria-hidden /> Add set
                        </Button>
                        <Button type="button" variant="outline" className="h-11" disabled={ex.sets.length <= 1} onClick={() => update((d) => void d.exercises[ei].sets.pop())} aria-label={`Remove last set of ${ex.name}`}>
                          −
                        </Button>
                      </div>

                      <div className="grid gap-1.5">
                        <label htmlFor={`note-${ex.key}`} className="text-xs font-medium text-muted-foreground">
                          Note for this exercise (just this workout)
                        </label>
                        <Textarea id={`note-${ex.key}`} value={ex.sessionNote} onChange={(e) => update((d) => void (d.exercises[ei].sessionNote = e.target.value))} rows={2} maxLength={500} className="text-base" placeholder="Felt heavy, elbow a bit sore…" />
                      </div>

                      <AttachMedia queue={mediaQueue} exerciseId={ex.exerciseId} compact />
                    </>
                  )}

                  <div className="flex flex-wrap gap-1 border-t pt-2">
                    <Button type="button" variant="ghost" size="sm" disabled={ei === 0} onClick={() => move(ei, -1)} aria-label={`Move ${ex.name} up`}>
                      <ArrowUpIcon aria-hidden /> Up
                    </Button>
                    <Button type="button" variant="ghost" size="sm" disabled={ei === draft.exercises.length - 1} onClick={() => move(ei, 1)} aria-label={`Move ${ex.name} down`}>
                      <ArrowDownIcon aria-hidden /> Down
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setPicker({ mode: "replace", key: ex.key })}>
                      <RefreshCwIcon aria-hidden /> Swap
                    </Button>
                    {!ex.skipped ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => update((d) => void (d.exercises[ei].skipped = true))}>
                        <SkipForwardIcon aria-hidden /> Skip
                      </Button>
                    ) : null}
                    {ex.programExerciseId === null || doneCount === 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          if (doneCount > 0 && !(await confirm({ title: `Remove ${ex.name}?`, description: "Its logged sets go too.", confirmLabel: "Remove" }))) return;
                          update((d) => void d.exercises.splice(ei, 1));
                        }}
                      >
                        <XIcon aria-hidden /> Remove
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <Button type="button" variant="outline" className="h-12 text-base" onClick={() => setPicker({ mode: "add" })}>
        <PlusIcon aria-hidden /> Add exercise
      </Button>

      <div className="grid gap-1.5">
        <Button type="button" className="h-14 w-full text-base" onClick={openFinish} disabled={loggedSets === 0}>
          Finish workout
        </Button>
        {loggedSets === 0 ? <p className="text-center text-caption text-muted-foreground">Tick off a set when you&apos;ve done it, then you can finish.</p> : null}
      </div>

      <RequestChecklist items={req.endItems} isAnswered={req.isAnswered} coachName={data.coachName} onNow={(r) => req.answer(r)} />

      <section aria-labelledby="whole-media" className="grid gap-2">
        <h2 id="whole-media" className="text-headline">
          Add photos or videos
        </h2>
        <MediaQueueList queue={mediaQueue} online={online} />
        <MediaGallery key={media.map((m) => m.id).join(",")} media={media} names={names} role="client" />
        <AttachMedia queue={mediaQueue} exerciseId={null} />
      </section>

      {data.completed ? null : <DiscardButton sessionId={data.sessionId} />}


      {rest ? <RestTimer endsAt={rest.endsAt} prefs={prefs} onAdjust={(delta) => setRest((r) => (r ? { endsAt: Math.max(nowMs(), r.endsAt + delta) } : r))} onStop={() => setRest(null)} /> : null}

      <ExercisePicker
        open={picker !== null}
        onOpenChange={(o) => !o && setPicker(null)}
        exercises={pickerList}
        recentIds={data.recentExerciseIds}
        favouriteIds={data.favouriteExerciseIds}
        role="client"
        coachName={data.coachName}
        title={picker?.mode === "replace" ? "Swap this exercise for…" : "Add exercise"}
        onPick={(e) => (picker?.mode === "replace" ? replaceExercise(picker.key, e) : addExercise(e))}
      />
      <ExerciseSheet exerciseId={sheet?.id ?? null} name={sheet?.name} open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} />
      {plates ? <PlateSheet open onOpenChange={(o) => !o && setPlates(null)} initialKg={plates.kg} /> : null}

      <FinishSheet
        open={finishOpen}
        onOpenChange={setFinishOpen}
        title={draft.title}
        onTitle={(v) => update((d) => void (d.title = v))}
        description={draft.description}
        onDescription={(v) => update((d) => void (d.description = v))}
        notes={draft.notes}
        onNotes={(v) => update((d) => void (d.notes = v))}
        totals={stats.totals}
        muscles={stats.muscles}
        elapsedSeconds={elapsed}
        livePrs={livePrs}
        mediaCount={media.length + mediaQueue.items.length}
        error={error}
        saving={saving}
        onSave={save}
        requests={
          <FinishRequests
            items={req.cardsAt("finish")}
            coachName={data.coachName}
            onNow={(r) => {
              setFinishOpen(false);
              req.answer(r);
            }}
            onLater={(r) => req.later(r.id)}
          />
        }
      />

      <AnswerSheet request={req.answering} open={req.answering !== null} onOpenChange={(o) => !o && req.answer(null)} uploads={req.uploads} surface="workout" sessionId={data.sessionId} online={online} onAnswered={(id) => { req.markAnswered(id); req.answer(null); }} />

      {saving && !finishOpen ? (
        <div role="status" className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit items-center gap-2 rounded-full bg-card px-4 py-2 text-sm shadow-pop">
          <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Saving
        </div>
      ) : null}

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
