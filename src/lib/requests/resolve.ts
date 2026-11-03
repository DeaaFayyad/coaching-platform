import { normalise, searchExercises, type SearchableExercise } from "@/lib/exercises/search";
import { TYPE_SPECS, type RequestDraft } from "./spec";

/**
 * Turning the exercise a coach typed ("Bench press", "squat") into a real library exercise, so "when they reach this exercise" has
 * something to match. Pure. An exact name wins; otherwise the best search hit counts only when the match is a confident one (every
 * word typed is in the name, or the name starts with it), never a vague guess.
 */
const CONFIDENT = 600;

export function matchExercise<T extends SearchableExercise>(text: string, library: T[]): T | null {
  const t = text.trim();
  if (t.length < 3) return null;
  const wanted = normalise(t);
  const exact = library.find((e) => !e.archived && normalise(e.name) === wanted);
  if (exact) return exact;
  const [hit] = searchExercises(library, t, {}, {}, 1);
  return hit && hit.score >= CONFIDENT ? hit.exercise : null;
}

/** The reminder that will really be used: "when they reach this exercise" needs an exercise, and without one it falls back to "during any workout" rather than blocking the request. */
export function effectiveReminder<M extends string>(mode: M, exerciseId: string | null | undefined): M | "any_workout" {
  return mode === "at_exercise" && !exerciseId ? "any_workout" : mode;
}

/**
 * A template or suggestion as a draft with its exercise linked to the library when it can be, so it sends as it is. `libraryName` is
 * the exact library name a built-in template means. With no confident match, "when they reach this exercise" falls back to "during
 * any workout" instead of leaving the coach stuck.
 */
export function resolveDraft<T extends SearchableExercise>(draft: RequestDraft, library: T[], libraryName?: string): { draft: RequestDraft; matched: T | null } {
  if (!TYPE_SPECS[draft.type].exercise) return { draft: { ...draft, exerciseId: null, exerciseLabel: "", reminderMode: effectiveReminder(draft.reminderMode, null) }, matched: null };
  const matched = draft.exerciseId ? (library.find((e) => e.id === draft.exerciseId) ?? null) : ((libraryName ? matchExercise(libraryName, library) : null) ?? matchExercise(draft.exerciseLabel, library));
  const exerciseId = matched?.id ?? draft.exerciseId;
  return { draft: { ...draft, exerciseId: exerciseId ?? null, exerciseLabel: exerciseId ? "" : draft.exerciseLabel, reminderMode: effectiveReminder(draft.reminderMode, exerciseId) }, matched };
}
