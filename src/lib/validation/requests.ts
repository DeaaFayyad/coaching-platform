import { z } from "zod";
import { uuidField, ymdField } from "./common";
import { CANT_REASONS, DUE_KINDS, REMINDER_MODES, REQUEST_STATUSES, REQUEST_TYPES, TYPE_SPECS } from "@/lib/requests/spec";

const httpsUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(500, "That link is too long").regex(/^https:\/\//i, "Use a link that starts with https://").optional(),
);

/** The request itself, as the coach's form sends it. `client_ids` is one or many (the same request is made for each). */
export const createRequestsSchema = z
  .object({
    client_ids: z.array(uuidField).min(1, "Pick at least one client").max(50, "That's a lot of clients at once. Try 50 or fewer."),
    type: z.enum(REQUEST_TYPES),
    title: z.string().trim().min(1, "Give the request a title").max(120, "Keep the title under 120 characters"),
    instructions: z.string().trim().max(1500, "Keep the instructions under 1500 characters").default(""),
    exercise_id: uuidField.nullish(),
    exercise_label: z.string().trim().max(120).default(""),
    example_url: httpsUrl,
    due_kind: z.enum(DUE_KINDS).default("no_rush"),
    due_on: ymdField.nullish(),
    reminder_mode: z.enum(REMINDER_MODES),
    repeat_until_done: z.boolean().default(false),
    repeat_cap: z.number().int().min(1).max(10).default(3),
    session_id: uuidField.nullish(),
    template_id: uuidField.nullish(),
    /** The suggestion this was made from, so it is not offered again. */
    suggestion_key: z.string().trim().max(80).optional(),
    origin: z.enum(["coach", "suggestion"]).default("coach"),
  })
  .refine((v) => v.due_kind !== "by_date" || !!v.due_on, { path: ["due_on"], message: "Pick a date" })
  .refine((v) => TYPE_SPECS[v.type].exercise || (!v.exercise_id && v.exercise_label === ""), { path: ["exercise_id"], message: "This kind of request doesn't use an exercise" })
  // "When they reach this exercise" only makes sense with an exercise (a free-text one cannot be matched, so it needs a real one).
  .refine((v) => v.reminder_mode !== "at_exercise" || !!v.exercise_id, { path: ["reminder_mode"], message: "Pick an exercise from the list to remind them at that exercise" });
export type CreateRequestsInput = z.infer<typeof createRequestsSchema>;

export const saveTemplateSchema = z.object({
  name: z.string().trim().min(1, "Name the template").max(80),
  type: z.enum(REQUEST_TYPES),
  title: z.string().trim().min(1, "Give the request a title").max(120),
  instructions: z.string().trim().max(1500).default(""),
  exercise_label: z.string().trim().max(120).default(""),
  example_url: httpsUrl,
  due_kind: z.enum(DUE_KINDS).default("no_rush"),
  reminder_mode: z.enum(REMINDER_MODES),
  repeat_until_done: z.boolean().default(false),
  repeat_cap: z.number().int().min(1).max(10).default(3),
});
export const templateIdSchema = z.object({ template_id: uuidField });

export const requestIdSchema = z.object({ request_id: uuidField });
export const setRequestStatusSchema = z.object({ request_id: uuidField, status: z.enum(["open", "closed"]) });

export const reviewSchema = z
  .object({
    submission_id: uuidField,
    verdict: z.enum(["looks_good", "redo"]),
    comment: z.string().trim().max(500, "Keep it under 500 characters").default(""),
  })
  .refine((v) => v.verdict !== "redo" || v.comment.length > 0, { path: ["comment"], message: "Say what you'd like them to redo, so they know" });

export const textAnswerSchema = z.object({ request_id: uuidField, body: z.string().trim().min(1, "Write your answer first").max(2000, "Keep it under 2000 characters") });
export const numberAnswerSchema = z.object({
  request_id: uuidField,
  value: z.coerce.number().min(1, "Enter a number").max(100000),
  unit: z.enum(["kg", "cm"]),
});

export const beginRequestUploadSchema = z.object({
  request_id: uuidField,
  mime_type: z.string().max(60),
  bytes: z.number().int().min(1).max(100 * 1024 * 1024),
  duration_seconds: z.number().min(0).max(600).optional(),
});
export const finishRequestUploadSchema = z.object({ submission_id: uuidField, has_thumb: z.boolean().default(false) });

export const requestEventSchema = z
  .object({
    request_id: uuidField,
    session_id: uuidField.nullish(),
    kind: z.enum(["shown", "passed", "later", "cant", "started"]),
    reason: z.enum(CANT_REASONS.map((r) => r.key) as [string, ...string[]]).nullish(),
    surface: z.enum(["today", "exercise", "workout", "end_of_workout", "finish", "check_in"]),
  })
  .refine((v) => !v.reason || v.kind === "cant", { path: ["reason"], message: "A reason goes with “I can't”" });
export type RequestEventInput = z.infer<typeof requestEventSchema>;

export const suggestionDecisionSchema = z.object({ client_id: uuidField, key: z.string().trim().min(1).max(80), decision: z.enum(["sent", "dismissed"]) });

export const listRequestsFilter = z.enum(["all", ...REQUEST_STATUSES]).default("all");

export const addVideoNoteSchema = z.object({ submission_id: uuidField, at_seconds: z.number().min(0).max(600), body: z.string().trim().min(1, "Write a note first").max(300, "Keep it under 300 characters") });
export const deleteVideoNoteSchema = z.object({ note_id: uuidField });
