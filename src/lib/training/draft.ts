import { plural } from "@/lib/format/plural";
import type { LoggerData, LoggerExercise, SavedSet } from "@/lib/data/training";
import { TYPE_SPECS, formatDuration, parseDuration, parseKm, type ExerciseType } from "./exercise-types";
import type { StatExercise, StatSet } from "./session-stats";

/**
 * The workout as it is being typed on the phone, and its conversions to what is saved. It lives in local storage as you go
 * (D-021), so a refresh, a dropped connection or a locked phone never loses a set; this file has no browser in it, so the rules
 * (older drafts still load, only the boxes an exercise shows are sent) are tested directly.
 */
export type SetKind = "normal" | "warmup" | "drop" | "failure";

export interface SetDraft {
  id: string;
  weight: string;
  reps: string;
  rpe: string;
  /** Time as typed ("1:30", "90") and distance in kilometres as typed. Only used by the types that show them. */
  duration: string;
  distance: string;
  done: boolean;
  setType: SetKind;
}

export interface ExerciseDraft extends LoggerExercise {
  sets: SetDraft[];
  /** The client's own rest for this exercise, in seconds, over the coach's default. */
  restOverride: number | null;
}

export interface Draft {
  exercises: ExerciseDraft[];
  notes: string;
  trackRpe: boolean;
  title: string;
  description: string;
}

export const uid = () => crypto.randomUUID();
export const blankSet = (): SetDraft => ({ id: uid(), weight: "", reps: "", rpe: "", duration: "", distance: "", done: false, setType: "normal" });

/** Accepts "62,5" as well as "62.5"; blank or junk becomes null. */
export const parseNumber = (v: string): number | null => {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};
export const firstInt = (v: string): number | null => {
  const m = /\d+/.exec(v);
  return m ? Number(m[0]) : null;
};

export const effectiveRest = (e: Pick<ExerciseDraft, "restOverride" | "restSeconds">): number => e.restOverride ?? e.restSeconds ?? 90;

const fromSaved = (s: SavedSet): SetDraft => ({
  id: uid(),
  weight: s.weightKg === null ? "" : String(s.weightKg),
  reps: s.reps === null ? "" : String(s.reps),
  rpe: s.rpe === null ? "" : String(s.rpe),
  duration: s.durationSeconds === null ? "" : formatDuration(s.durationSeconds),
  distance: s.distanceM === null ? "" : String(s.distanceM / 1000),
  done: true,
  setType: s.setType ?? (s.isWarmup ? "warmup" : "normal"),
});

export function initialDraft(data: LoggerData): Draft {
  const exercises: ExerciseDraft[] = data.exercises.map((e) => {
    const saved = data.saved.filter((s) => s.exerciseId === e.exerciseId).sort((a, b) => a.setNumber - b.setNumber);
    const sets: SetDraft[] = saved.length > 0 ? saved.map(fromSaved) : Array.from({ length: Math.max(1, e.targetSets) }, blankSet);
    return { ...e, sets, restOverride: null };
  });
  return { exercises, notes: data.notes, trackRpe: data.exercises.some((e) => e.targetRpe !== null), title: data.title, description: data.description };
}

/** A set saved by an older version of the app (a `warmup` flag, no time or distance boxes) brought up to date. */
export function normaliseSet(x: Partial<SetDraft> & { warmup?: boolean }): SetDraft {
  return { ...blankSet(), ...x, id: x.id ?? uid(), setType: x.setType ?? (x.warmup ? "warmup" : "normal") };
}

/**
 * Merges what the server says about the workout with what was typed before (an interrupted draft): the plan and last-session info
 * are the server's, the typed sets and notes are the person's. Drafts from older versions keep working.
 */
export function mergeDraft(fresh: Draft, stored: Partial<Draft> | null | undefined): Draft {
  if (!stored || !Array.isArray(stored.exercises)) return fresh;
  const restored = fresh.exercises.map((e) => {
    const saved = stored.exercises?.find((x) => x.key === e.key);
    return saved ? { ...e, sets: (saved.sets ?? []).map(normaliseSet), sessionNote: saved.sessionNote ?? e.sessionNote, skipped: saved.skipped ?? e.skipped, restOverride: saved.restOverride ?? null } : e;
  });
  const adHoc: ExerciseDraft[] = (stored.exercises ?? [])
    .filter((x) => !fresh.exercises.some((e) => e.key === x.key))
    .map((x) => ({ ...x, exerciseType: x.exerciseType ?? ("weight_reps" as ExerciseType), supersetGroup: x.supersetGroup ?? null, priorBests: x.priorBests ?? {}, sessionNote: x.sessionNote ?? "", skipped: x.skipped ?? false, restOverride: x.restOverride ?? null, sets: (x.sets ?? []).map(normaliseSet) }));
  return {
    // The stored order is the person's: they may have moved things around.
    exercises: orderLike([...restored, ...adHoc], stored.exercises.map((x) => x.key)),
    notes: stored.notes ?? fresh.notes,
    trackRpe: stored.trackRpe ?? fresh.trackRpe,
    title: stored.title ?? fresh.title,
    description: stored.description ?? fresh.description,
  };
}

function orderLike<T extends { key: string }>(items: T[], keys: string[]): T[] {
  const rank = new Map(keys.map((k, i) => [k, i]));
  return [...items].sort((a, b) => (rank.get(a.key) ?? 1e9) - (rank.get(b.key) ?? 1e9));
}

/** The sets that are ticked, in the shape the server saves. Boxes an exercise doesn't show are never sent. */
export function draftToSaveSets(draft: Draft) {
  return draft.exercises
    .filter((e) => !e.skipped)
    .flatMap((e, position) => {
      const fields = TYPE_SPECS[e.exerciseType].fields;
      return e.sets
        .filter((s) => s.done)
        .map((s, i) => {
          const reps = fields.includes("reps") ? parseNumber(s.reps) : null;
          return {
            exercise_id: e.exerciseId,
            program_exercise_id: e.programExerciseId,
            position,
            set_number: i + 1,
            reps: reps === null ? null : Math.round(reps),
            weight_kg: fields.includes("weight") ? parseNumber(s.weight) : null,
            rpe: draft.trackRpe && fields.includes("reps") ? parseNumber(s.rpe) : null,
            is_warmup: s.setType === "warmup",
            set_type: s.setType,
            duration_seconds: fields.includes("duration") ? parseDuration(s.duration) : null,
            distance_m: fields.includes("distance") ? parseKm(s.distance) : null,
            note: "",
          };
        });
    });
}

/** What to tell the server about exercises that have a note or were skipped. */
export function draftExerciseNotes(draft: Draft) {
  return draft.exercises.filter((e) => e.sessionNote.trim() !== "" || e.skipped).map((e) => ({ exercise_id: e.exerciseId, note: e.sessionNote.trim(), skipped: e.skipped }));
}

/** The ticked sets as the finish screen's numbers read them. */
export function draftStats(draft: Draft): { sets: StatSet[]; exercises: Map<string, StatExercise> } {
  const exercises = new Map<string, StatExercise>();
  const sets: StatSet[] = [];
  for (const e of draft.exercises.filter((x) => !x.skipped)) {
    exercises.set(e.exerciseId, { id: e.exerciseId, name: e.name, muscleGroup: e.muscleGroup, type: e.exerciseType });
    for (const s of e.sets.filter((x) => x.done)) {
      sets.push({ exerciseId: e.exerciseId, reps: parseNumber(s.reps), weightKg: parseNumber(s.weight), durationSeconds: parseDuration(s.duration), distanceM: parseKm(s.distance), isWarmup: s.setType === "warmup" });
    }
  }
  return { sets, exercises };
}

/**
 * A previous set as a short phrase for the PREVIOUS column: "60 kg × 8", "1:15", "5.2 km 30:00". `compact` drops the spaces and
 * the unit that the column heading already gives ("60×8"), for a phone where the column is a few characters wide.
 */
export function describePrevious(type: ExerciseType, s: { weightKg: number | null; reps: number | null; durationSeconds?: number | null; distanceM?: number | null } | undefined, compact = false): string {
  if (!s) return "–";
  const kg = (v: number) => `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(v)}`;
  const spec = TYPE_SPECS[type];
  const parts: string[] = [];
  const hasWeight = spec.fields.includes("weight") && !!s.weightKg;
  if (hasWeight) parts.push(compact ? kg(s.weightKg as number) : `${kg(s.weightKg as number)} kg`);
  if (spec.fields.includes("reps") && s.reps !== null) parts.push(hasWeight ? (compact ? `×${s.reps}` : `× ${s.reps}`) : compact ? String(s.reps) : `${plural(s.reps, "rep")}`);
  if (spec.fields.includes("distance") && s.distanceM) parts.push(compact ? kg(s.distanceM / 1000) : `${kg(s.distanceM / 1000)} km`);
  if (spec.fields.includes("duration") && s.durationSeconds) parts.push(formatDuration(s.durationSeconds));
  return parts.length ? parts.join(compact ? "" : " ") : "–";
}

/**
 * The grey suggestion in one set row: that same set last time, otherwise the coach's target. Never another set's numbers, so a
 * row with nothing under "Previous" borrows none.
 */
export function rowSuggestion(
  plan: { exerciseType: ExerciseType; targetLoadKg: number | null; targetReps: string },
  previous?: { weightKg: number | null; reps: number | null; durationSeconds?: number | null; distanceM?: number | null },
): { weight: string; reps: string; duration: string; distance: string } {
  // For a timed exercise the plan's "reps" box holds the time ("45", "1:00").
  const plannedTime = parseDuration(plan.targetReps) !== null && TYPE_SPECS[plan.exerciseType].fields.includes("duration") ? plan.targetReps : "";
  return {
    weight: previous?.weightKg ? String(previous.weightKg) : plan.targetLoadKg ? String(plan.targetLoadKg) : "",
    reps: previous?.reps != null ? String(previous.reps) : plan.targetReps,
    duration: previous?.durationSeconds ? formatDuration(previous.durationSeconds) : plannedTime,
    distance: previous?.distanceM ? String(previous.distanceM / 1000) : "",
  };
}

/** The values a tap on the PREVIOUS cell copies into the boxes (as typed text). */
export function previousToDraft(type: ExerciseType, s: { weightKg: number | null; reps: number | null; durationSeconds?: number | null; distanceM?: number | null }): Partial<SetDraft> {
  const fields = TYPE_SPECS[type].fields;
  const out: Partial<SetDraft> = {};
  if (fields.includes("weight") && s.weightKg !== null) out.weight = String(s.weightKg);
  if (fields.includes("reps") && s.reps !== null) out.reps = String(s.reps);
  if (fields.includes("duration") && s.durationSeconds) out.duration = formatDuration(s.durationSeconds);
  if (fields.includes("distance") && s.distanceM) out.distance = String(s.distanceM / 1000);
  return out;
}
