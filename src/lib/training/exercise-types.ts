import type { PrType } from "./pr";

/**
 * How a set of an exercise is logged. The exercise's type decides which boxes a set shows, what counts as a finished set, which
 * records it can set, and what it means. Pure: no I/O, fully unit tested (PLAN-v3 Part 3, D-153).
 *
 *   weight_reps          kg and reps                      barbell bench press
 *   bodyweight_reps      reps                             push-up
 *   weighted_bodyweight  added kg and reps                weighted pull-up
 *   assisted_bodyweight  assistance kg and reps           assisted pull-up (less assistance is better)
 *   duration             time                             plank
 *   distance_duration    distance and time                run
 *   weight_duration      kg and time                      farmer's carry
 */
export const EXERCISE_TYPES = ["weight_reps", "bodyweight_reps", "weighted_bodyweight", "assisted_bodyweight", "duration", "distance_duration", "weight_duration"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export type SetField = "weight" | "reps" | "duration" | "distance";

export interface TypeSpec {
  label: string;
  /** One line for the picker: what is logged. */
  blurb: string;
  /** The boxes in a set row, left to right. */
  fields: SetField[];
  /** What the weight box means for this type (null: there is no weight box). */
  weightMeaning: "load" | "added" | "assistance" | null;
  /** The short label on the weight box. */
  weightLabel: string | null;
  /** The records this kind of exercise can set. */
  prTypes: PrType[];
}

export const TYPE_SPECS: Record<ExerciseType, TypeSpec> = {
  weight_reps: { label: "Weight and reps", blurb: "kg and reps, like a bench press", fields: ["weight", "reps"], weightMeaning: "load", weightLabel: "kg", prTypes: ["max_weight", "est_1rm", "best_set_volume"] },
  bodyweight_reps: { label: "Bodyweight reps", blurb: "just reps, like a push-up", fields: ["reps"], weightMeaning: null, weightLabel: null, prTypes: ["max_reps"] },
  weighted_bodyweight: { label: "Weighted bodyweight", blurb: "added kg and reps, like a weighted pull-up", fields: ["weight", "reps"], weightMeaning: "added", weightLabel: "+kg", prTypes: ["max_weight", "best_set_volume", "max_reps"] },
  assisted_bodyweight: { label: "Assisted bodyweight", blurb: "assistance kg and reps, like an assisted pull-up", fields: ["weight", "reps"], weightMeaning: "assistance", weightLabel: "assist kg", prTypes: ["min_assist", "max_reps"] },
  duration: { label: "Time", blurb: "how long, like a plank", fields: ["duration"], weightMeaning: null, weightLabel: null, prTypes: ["max_duration"] },
  distance_duration: { label: "Distance and time", blurb: "how far and how long, like a run", fields: ["distance", "duration"], weightMeaning: null, weightLabel: null, prTypes: ["max_distance", "max_duration"] },
  weight_duration: { label: "Weight and time", blurb: "kg and how long, like a farmer's carry", fields: ["weight", "duration"], weightMeaning: "load", weightLabel: "kg", prTypes: ["max_weight", "max_duration"] },
};

export const isExerciseType = (v: unknown): v is ExerciseType => typeof v === "string" && (EXERCISE_TYPES as readonly string[]).includes(v);

/** What one logged set holds. Anything the exercise's type doesn't use is null. */
export interface SetValues {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
}

const pos = (n: number | null | undefined): n is number => n !== null && n !== undefined && Number.isFinite(n) && n > 0;

/** Does this set count? (A set with nothing meaningful in it is not logged, and cannot set a record.) */
export function isSetComplete(type: ExerciseType, v: SetValues): boolean {
  switch (type) {
    case "weight_reps":
    case "bodyweight_reps":
    case "weighted_bodyweight":
    case "assisted_bodyweight":
      return pos(v.reps);
    case "duration":
    case "weight_duration":
      return pos(v.durationSeconds);
    case "distance_duration":
      return pos(v.distanceM) || pos(v.durationSeconds);
  }
}

/** Why a set can't be saved as it is, in words a person can act on; null when it is fine. */
export function setProblem(type: ExerciseType, v: SetValues): string | null {
  const spec = TYPE_SPECS[type];
  if (spec.fields.includes("reps") && v.reps !== null && (!Number.isInteger(v.reps) || v.reps < 0 || v.reps > 500)) return "Reps should be a whole number from 0 to 500.";
  if (spec.fields.includes("weight") && v.weightKg !== null && (v.weightKg < 0 || v.weightKg > 1000)) return "Weight should be between 0 and 1000 kg.";
  if (spec.fields.includes("duration") && v.durationSeconds !== null && (v.durationSeconds < 0 || v.durationSeconds > 86_400)) return "Time should be under 24 hours.";
  if (spec.fields.includes("distance") && v.distanceM !== null && (v.distanceM < 0 || v.distanceM > 999_000)) return "Distance should be under 999 km.";
  return null;
}

/** kg x reps for the types where that means something; 0 otherwise. Used for "best set" and muscle-group volume. */
export function setVolumeKg(type: ExerciseType, v: SetValues): number {
  if ((type === "weight_reps" || type === "weighted_bodyweight") && pos(v.weightKg) && pos(v.reps)) return Math.round(v.weightKg * v.reps * 10) / 10;
  return 0;
}

// --- time and distance: how people type them and how we show them ------------------------------------------------

/** "90", "1:30", "1m30s", "1h02m", "45s" to seconds; null for anything else. */
export function parseDuration(input: string): number | null {
  const t = input.trim().toLowerCase();
  if (t === "") return null;
  const colon = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(t);
  if (colon) return colon[3] !== undefined ? Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3]) : Number(colon[1]) * 60 + Number(colon[2]);
  const words = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(t);
  if (words && (words[1] || words[2] || words[3])) return Number(words[1] ?? 0) * 3600 + Number(words[2] ?? 0) * 60 + Number(words[3] ?? 0);
  if (/^\d+$/.test(t)) return Number(t);
  return null;
}

/** 90 -> "1:30"; 3723 -> "1:02:03". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Kilometres typed by a person ("5", "5,2") to metres; null for junk. */
export function parseKm(input: string): number | null {
  const t = input.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000 * 10) / 10 : null;
}

/** 5200 -> "5.2 km"; 800 -> "800 m". */
export function formatDistance(metres: number): string {
  const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 });
  return metres >= 1000 ? `${nf.format(metres / 1000)} km` : `${nf.format(metres)} m`;
}

// --- choosing a type for an exercise that has none yet ---------------------------------------------------------

/**
 * A sensible type for an exercise from what is known about it (the import, and the default offered for a custom exercise). A
 * person can always change it; this only saves them a tap.
 */
export function guessExerciseType(x: { name: string; equipment?: string | null; category?: string | null }): ExerciseType {
  const name = x.name.toLowerCase();
  const equipment = (x.equipment ?? "").toLowerCase();
  const bodyOnly = equipment === "" || equipment === "bodyweight" || equipment === "body only";
  if (x.category === "cardio" || /\b(run|running|jog|sprint|cycling|bike|rowing machine|treadmill|elliptical|stair\s?climber|swim)\b/.test(name)) return "distance_duration";
  if (x.category === "stretching" || /\b(stretch|plank|wall sit|dead hang|isometric|hold)\b/.test(name)) return "duration";
  if (/\bassisted\b/.test(name)) return "assisted_bodyweight";
  if (/\bweighted\b/.test(name) && bodyOnly) return "weighted_bodyweight";
  if (/\b(carry|farmer|sled|prowler|drag)\b/.test(name)) return "weight_duration";
  if (bodyOnly && equipment !== "") return "bodyweight_reps";
  return "weight_reps";
}
