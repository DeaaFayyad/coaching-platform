import { plural } from "@/lib/format/plural";
import { z } from "zod";
import { emptyToUndefined, requiredText, uuidField } from "@/lib/validation/common";
import { LINKED_METRICS, MAX_QUESTIONS, MAX_TEXT_ANSWER, METRIC_RANGES, QUESTION_TYPES, SCALE_DEFAULTS, type AnswerInput, type Question } from "./types";

// --- the form (what the coach builds) ---------------------------------------------------------------
const finite = z.number().refine(Number.isFinite, "Enter a number");

const configSchema = z
  .object({
    min: z.number().int().min(0).max(100000).optional(),
    max: z.number().int().min(0).max(100000).optional(),
    minLabel: z.string().trim().max(30).optional(),
    maxLabel: z.string().trim().max(30).optional(),
    unit: z.string().trim().max(10).optional(),
    linked_metric: z.enum(LINKED_METRICS).optional(),
  })
  .strict();

export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{1,40}$/i, "Invalid question id"),
    type: z.enum(QUESTION_TYPES),
    label: requiredText(200, "Question"),
    required: z.boolean(),
    help: z.string().trim().max(300),
    config: configSchema,
  })
  .superRefine((qn, ctx) => {
    const c = qn.config;
    if (qn.type === "scale") {
      const min = c.min ?? SCALE_DEFAULTS.min;
      const max = c.max ?? SCALE_DEFAULTS.max;
      if (min >= max) ctx.addIssue({ code: "custom", path: ["config", "max"], message: "The top of the scale must be above the bottom" });
      if (max > 10) ctx.addIssue({ code: "custom", path: ["config", "max"], message: "Scales go up to 10" });
    }
    if (qn.type === "number" && c.min !== undefined && c.max !== undefined && c.min >= c.max) {
      ctx.addIssue({ code: "custom", path: ["config", "max"], message: "The maximum must be above the minimum" });
    }
    if (c.linked_metric && qn.type !== "number") ctx.addIssue({ code: "custom", path: ["config", "linked_metric"], message: "Only number questions can feed progress" });
  });

export const formQuestionsSchema = z
  .array(questionSchema)
  .max(MAX_QUESTIONS, `${plural(MAX_QUESTIONS, "question")} at most`)
  .superRefine((qs, ctx) => {
    const ids = new Set<string>();
    const metrics = new Set<string>();
    qs.forEach((qn, i) => {
      if (ids.has(qn.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: "Duplicate question" });
      ids.add(qn.id);
      const m = qn.config.linked_metric;
      if (m) {
        if (metrics.has(m)) ctx.addIssue({ code: "custom", path: [i, "config", "linked_metric"], message: `Only one question can record ${METRIC_RANGES[m].label.toLowerCase()}` });
        metrics.add(m);
      }
    });
  });

export const saveFormSchema = z.object({
  id: z.preprocess(emptyToUndefined, uuidField.optional()),
  name: requiredText(80, "Form name"),
  description: z.string().trim().max(500),
  questions: formQuestionsSchema,
});

// --- answers (what the client sends) ----------------------------------------------------------------
export const answerInputSchema = z
  .object({
    question_id: z.string().max(64),
    value_number: finite.nullish(),
    value_text: z.string().max(MAX_TEXT_ANSWER).nullish(),
    value_bool: z.boolean().nullish(),
    photo_id: uuidField.nullish(),
  })
  .strict();

export const submitCheckInSchema = z.object({
  check_in_id: uuidField,
  answers: z.array(answerInputSchema).max(40),
});

export type AnswerErrors = Record<string, string>;

export interface ValidatedAnswers {
  ok: boolean;
  /** Question id -> message, for the UI. */
  errors: AnswerErrors;
  /** Cleaned answers (blank optional answers dropped), ready for the RPC. */
  answers: AnswerInput[];
}

function present(a: AnswerInput | undefined): boolean {
  if (!a) return false;
  if (a.value_number !== null && a.value_number !== undefined) return true;
  if (a.value_bool !== null && a.value_bool !== undefined) return true;
  if (a.photo_id) return true;
  return typeof a.value_text === "string" && a.value_text.trim() !== "";
}

/** Checks the answers against the questions the check-in actually asked (the snapshot), never against the live form. */
export function validateAnswers(questions: Question[], given: AnswerInput[]): ValidatedAnswers {
  const errors: AnswerErrors = {};
  const out: AnswerInput[] = [];
  const byId = new Map(given.map((a) => [a.question_id, a]));
  const known = new Set(questions.map((qn) => qn.id));
  for (const a of given) if (!known.has(a.question_id)) errors[a.question_id] = "That question isn't part of this check-in";

  for (const qn of questions) {
    const a = byId.get(qn.id);
    if (!present(a)) {
      if (qn.required) errors[qn.id] = "Please answer this one";
      continue;
    }
    const answer = a as AnswerInput;
    switch (qn.type) {
      case "scale": {
        const min = qn.config.min ?? SCALE_DEFAULTS.min;
        const max = qn.config.max ?? SCALE_DEFAULTS.max;
        const v = answer.value_number;
        if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) errors[qn.id] = `Choose a number from ${min} to ${max}`;
        else out.push({ question_id: qn.id, value_number: v });
        break;
      }
      case "number": {
        const v = answer.value_number;
        const range = qn.config.linked_metric ? METRIC_RANGES[qn.config.linked_metric] : { min: qn.config.min ?? 0, max: qn.config.max ?? 100000 };
        if (typeof v !== "number") errors[qn.id] = "Enter a number";
        else if (v < range.min || v > range.max) errors[qn.id] = `Enter a value between ${range.min} and ${range.max}`;
        else out.push({ question_id: qn.id, value_number: v });
        break;
      }
      case "text": {
        const t = (answer.value_text ?? "").trim();
        if (t.length > MAX_TEXT_ANSWER) errors[qn.id] = `Keep it under ${MAX_TEXT_ANSWER} characters`;
        else out.push({ question_id: qn.id, value_text: t });
        break;
      }
      case "yes_no": {
        if (typeof answer.value_bool !== "boolean") errors[qn.id] = "Choose yes or no";
        else out.push({ question_id: qn.id, value_bool: answer.value_bool });
        break;
      }
      case "photo": {
        if (!answer.photo_id) errors[qn.id] = "Add a photo or skip this question";
        else out.push({ question_id: qn.id, photo_id: answer.photo_id });
        break;
      }
    }
  }
  return { ok: Object.keys(errors).length === 0, errors, answers: out };
}

/** Parses a snapshot read back from the database; tolerant of old shapes so a check-in never fails to render. */
export function questionsFromSnapshot(snapshot: unknown): Question[] {
  const raw = (snapshot as { questions?: unknown } | null)?.questions;
  const parsed = formQuestionsSchema.safeParse(raw);
  return parsed.success ? (parsed.data as Question[]) : [];
}
