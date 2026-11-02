import { z } from "zod";
import { MAX_QUESTION_CHARS } from "@/lib/ai/limits-constants";
import { checkbox, uuidField } from "./common";

export const checkInAiSchema = z.object({ check_in_id: uuidField, fresh: z.boolean().optional() });
export const askSchema = z.object({ question: z.string().trim().min(3, "Ask a question").max(MAX_QUESTION_CHARS, `Keep it under ${MAX_QUESTION_CHARS} characters`) });
export const rateSchema = z.object({ id: uuidField, rating: z.union([z.literal(1), z.literal(-1), z.literal(0)]) });
export const explainRiskSchema = z.object({ client_id: uuidField });

export const aiSettingsSchema = z.object({
  ai_enabled: checkbox,
  /** Must be ticked to switch AI on; the database also refuses AI without a recorded acknowledgement. */
  acknowledge: checkbox,
  digests_enabled: checkbox,
  max_requests_per_hour: z.coerce.number().int("Whole numbers only").min(1).max(500),
  max_requests_per_day: z.coerce.number().int("Whole numbers only").min(1).max(5000),
  monthly_token_budget: z.coerce.number().int("Whole numbers only").min(10_000, "At least 10,000").max(100_000_000),
});

const line = z.string().trim().min(1).max(200);
export const saveDigestSchema = z.object({ id: uuidField, headline: z.string().trim().min(1, "Add a headline").max(200), wins: z.array(line).max(5), focus: z.array(line).max(5) });
export const digestIdSchema = z.object({ id: uuidField });
/** `confirm_send` says the coach has seen the warnings about this summary (empty wording, a quiet week) and wants it sent anyway. */
export const approveDigestSchema = digestIdSchema.extend({ confirm_send: z.boolean().optional() });

export const congratsAiSchema = z.object({ client_id: uuidField, key: z.string().min(3).max(80), fresh: z.boolean().optional() });
export const recapIdAiSchema = z.object({ id: uuidField, fresh: z.boolean().optional() });
