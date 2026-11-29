import { z } from "zod";
import { Constants } from "@/lib/db/types";
import { EXERCISE_TYPES } from "@/lib/training/exercise-types";
import { emptyToUndefined, optionalText, requiredText, uuidField, ymdField } from "./common";

const muscleGroup = z.enum(Constants.public.Enums.muscle_group);
const equipment = z.enum(Constants.public.Enums.equipment_type);

// --- exercises --------------------------------------------------------------------------------------
const httpsUrl = z
  .string()
  .trim()
  .max(300, "That link is too long")
  .refine((v) => /^https:\/\/\S+$/i.test(v), "Use a full https:// link");

export const exerciseType = z.enum(EXERCISE_TYPES, { error: "Choose how this exercise is logged" });

export const createExerciseSchema = z.object({
  name: requiredText(80, "Name"),
  muscle_group: muscleGroup,
  equipment: equipment.default("other"),
  // Every custom exercise says how it is logged; there is no default to forget.
  exercise_type: exerciseType,
  instructions: optionalText(2000),
  video_url: z.preprocess(emptyToUndefined, httpsUrl.optional()),
});

export const updateExerciseSchema = createExerciseSchema.extend({ id: uuidField });

export const requestExerciseSchema = z.object({
  name: requiredText(80, "Exercise name"),
  note: optionalText(500),
});

export const favouriteExerciseSchema = z.object({ exercise_id: uuidField, on: z.boolean() });

export const exerciseDetailSchema = z.object({ exercise_id: uuidField, client_id: uuidField.optional() });

export const coachNoteSchema = z.object({
  exercise_id: uuidField,
  cues: optionalText(2000),
  video_url: z.preprocess(emptyToUndefined, httpsUrl.optional()),
});

export const archiveExerciseSchema = z.object({
  id: uuidField,
  archived: z.preprocess((v) => v === "true" || v === true || v === "on", z.boolean()),
});

// --- programs ---------------------------------------------------------------------------------------
export const createProgramSchema = z.object({
  name: requiredText(80, "Program name"),
  description: optionalText(1000),
});

export const programExerciseSchema = z.object({
  id: uuidField,
  exercise_id: uuidField,
  sets: z.number().int("Whole sets only").min(1, "At least 1 set").max(20, "20 sets at most"),
  reps: z.string().trim().min(1, "Enter reps, e.g. 8-10").max(20, "Keep reps short"),
  target_load_kg: z.number().min(0).max(1000).nullable(),
  target_rpe: z.number().min(1).max(10).nullable(),
  rest_seconds: z.number().int().min(0).max(1800).nullable(),
  notes: z.string().trim().max(500),
  superset_group: z.string().trim().max(10).nullable(),
});

export const programDaySchema = z.object({
  id: uuidField,
  name: requiredText(60, "Day name"),
  notes: z.string().trim().max(1000),
  exercises: z.array(programExerciseSchema).max(40, "40 exercises per day at most"),
});

export const programWeekSchema = z.object({
  id: uuidField,
  name: z.string().trim().max(60).nullable(),
  days: z.array(programDaySchema).max(14, "14 days per week at most"),
});

const weekdayList = z
  .array(z.number().int().min(0).max(6))
  .max(7)
  .refine((v) => new Set(v).size === v.length, "Each weekday once");

export const programTreeSchema = z
  .object({
    id: uuidField,
    name: requiredText(80, "Program name"),
    description: z.string().trim().max(1000),
    schedule_weekdays: weekdayList,
    weeks: z.array(programWeekSchema).min(1, "A program needs at least one week").max(52, "52 weeks at most"),
  })
  .superRefine((tree, ctx) => {
    const seen = new Set<string>();
    const note = (id: string) => {
      if (seen.has(id)) ctx.addIssue({ code: "custom", message: "Duplicate id in program", path: [] });
      seen.add(id);
    };
    for (const w of tree.weeks) {
      note(w.id);
      for (const d of w.days) {
        note(d.id);
        for (const e of d.exercises) note(e.id);
      }
    }
  });

export const duplicateProgramSchema = z.object({ program_id: uuidField, name: optionalText(80) });

const weekdayField = z.preprocess(
  (v) => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]),
  z.array(z.coerce.number().int().min(0).max(6)).max(7),
);

export const assignProgramSchema = z.object({
  program_id: uuidField,
  client_id: uuidField,
  start_date: ymdField,
  weekdays: weekdayField,
});

export const endProgramSchema = z.object({
  program_id: uuidField,
  outcome: z.enum(["completed", "cancelled"]),
});

export const deleteProgramSchema = z.object({ program_id: uuidField });

// --- workouts ---------------------------------------------------------------------------------------
export const startSessionSchema = z.object({
  program_day_id: z.preprocess(emptyToUndefined, uuidField.optional()),
});

const nullableNumber = (min: number, max: number) => z.number().min(min).max(max).nullable();

export const SET_TYPES = ["normal", "warmup", "drop", "failure"] as const;

export const workoutSetSchema = z.object({
  exercise_id: uuidField,
  program_exercise_id: uuidField.nullable(),
  position: z.number().int().min(0).max(99),
  set_number: z.number().int().min(1).max(100),
  reps: z.number().int().min(0).max(500).nullable(),
  /** The load; for a weighted bodyweight exercise the ADDED load, for an assisted one the ASSISTANCE. */
  weight_kg: nullableNumber(0, 1000),
  rpe: nullableNumber(1, 10),
  is_warmup: z.boolean(),
  /** Older drafts do not have these; they read as a normal set with no time or distance. */
  set_type: z.enum(SET_TYPES).default("normal"),
  duration_seconds: z.number().int().min(0).max(86_400).nullable().default(null),
  distance_m: nullableNumber(0, 999_000).default(null),
  note: z.string().trim().max(300),
});

export const exerciseSessionNoteSchema = z.object({
  exercise_id: uuidField,
  note: z.string().trim().max(500),
  skipped: z.boolean().default(false),
});

export const finishWorkoutSchema = z.object({
  session_id: uuidField,
  notes: z.string().trim().max(2000),
  /** What the finished workout is called (the plan's name unless they change it) and a line or two about it. */
  title: z.string().trim().max(80).default(""),
  description: z.string().trim().max(1000).default(""),
  exercise_notes: z.array(exerciseSessionNoteSchema).max(60).default([]),
  sets: z.array(workoutSetSchema).min(1, "Log at least one set before finishing").max(500),
});

export const repeatWorkoutSchema = z.object({ session_id: uuidField });

export const beginMediaSchema = z.object({
  session_id: uuidField,
  exercise_id: uuidField.optional(),
  set_number: z.number().int().min(1).max(100).optional(),
  mime_type: z.string().max(60),
  bytes: z.number().int().min(1).max(100 * 1024 * 1024),
  duration_seconds: z.number().min(0).max(600).optional(),
  caption: z.string().trim().max(300).default(""),
});
export const finishMediaSchema = z.object({ media_id: uuidField, has_thumb: z.boolean().default(false), caption: z.string().trim().max(300).optional() });
export const mediaIdSchema = z.object({ media_id: uuidField });
export const mediaCommentSchema = z.object({ media_id: uuidField, body: z.string().trim().min(1, "Write a comment first").max(500, "Keep it under 500 characters") });

export const discardSessionSchema = z.object({ session_id: uuidField });

export type FinishWorkoutInput = z.infer<typeof finishWorkoutSchema>;

export const progressionDecisionSchema = z.object({ client_id: uuidField, key: z.string().trim().min(1).max(120), decision: z.enum(["approved", "dismissed"]) });

export const exerciseHistorySchema = z.object({
  session_id: uuidField,
  exercise_id: uuidField,
  /** Working set rows on screen, so "last time" is a session that did at least that many when there is one. */
  sets: z.number().int().min(0).max(50).default(3),
});
