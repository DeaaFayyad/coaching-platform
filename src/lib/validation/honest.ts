import { z } from "zod";
import { JOURNAL_THEMES, LOG_REASONS, LOG_STATES, MAX_HELP_NOTE, MAX_JOURNAL, MAX_QUICK_NOTE, VISIBILITIES } from "@/lib/honest/constants";
import { uuidField, ymdField } from "./common";

const state = z.enum(LOG_STATES);
const note = z.string().trim().max(MAX_QUICK_NOTE, `Keep it under ${MAX_QUICK_NOTE} characters`);

/** One day's quick log. `log_date` is today or yesterday (checked in the action, in the client's own timezone). */
export const quickLogSchema = z
  .object({
    log_date: ymdField,
    training: state.nullable().optional(),
    nutrition: state.nullable().optional(),
    reasons: z.array(z.enum(LOG_REASONS)).max(5).default([]),
    note: note.nullable().optional(),
    visibility: z.enum(VISIBILITIES).default("coach"),
  })
  .refine((v) => v.training != null || v.nutrition != null, { message: "Pick how training or food went", path: ["training"] });

export const journalSchema = z.object({
  id: uuidField.optional(),
  body: z.string().trim().min(1, "Write something first").max(MAX_JOURNAL, `Keep it under ${MAX_JOURNAL} characters`),
  visibility: z.enum(VISIBILITIES).default("coach"),
  themes: z.array(z.enum(JOURNAL_THEMES)).max(4).default([]),
});

export const entryIdSchema = z.object({ id: uuidField });
export const helpNowSchema = z.object({ note: z.string().trim().max(MAX_HELP_NOTE).optional() });
/** "Tell my coach": a one-tap share of a private entry's existence, never its text (see tellCoachSupportNeeded). */
export const tellCoachSchema = z.object({ source: z.enum(["journal", "quick_log"]), id: uuidField });
export const journalReleaseSchema = z.object({ journal_release: z.enum(["at_check_in", "immediately"]) });
