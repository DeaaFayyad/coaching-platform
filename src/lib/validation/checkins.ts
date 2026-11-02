import { z } from "zod";
import { emptyToUndefined, uuidField } from "./common";

const reviewStatus = z.enum(["new", "reviewed", "needs_follow_up"]);

export const setScheduleSchema = z.object({
  client_id: uuidField,
  form_id: z.preprocess(emptyToUndefined, uuidField.optional()),
  weekday: z.coerce.number().int().min(0).max(6),
  active: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});

export const sendCheckInNowSchema = z.object({
  client_id: uuidField,
  form_id: z.preprocess(emptyToUndefined, uuidField.optional()),
});

export const reviewCheckInSchema = z.object({
  id: uuidField,
  review_status: reviewStatus,
  coach_notes: z.string().trim().max(4000, "Keep notes under 4000 characters").optional(),
});

export const resolveFlagSchema = z.object({ id: uuidField });
export const formIdSchema = z.object({ id: uuidField });

/** `<clientId>/<uuid>.jpg`, exactly what the browser uploader produces. */
const attachmentPath = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i, "Invalid attachment");

export const sendMessageSchema = z
  .object({
    /** Required for a coach (which client); ignored for a client (always themselves). */
    client_id: uuidField.optional(),
    body: z.string().trim().max(4000, "Keep messages under 4000 characters"),
    attachment_path: attachmentPath.optional(),
    /** Set by the AI reply drafter in Phase 5 when the coach used a draft. */
    draft_source: z.enum(["ai_edited", "ai_unedited"]).optional(),
  })
  .refine((m) => m.body !== "" || m.attachment_path !== undefined, { message: "Write a message or add a photo", path: ["body"] });

export const emptySchema = z.object({});
export const conversationSchema = z.object({ client_id: uuidField.optional() });
export const messagesAfterSchema = z.object({ client_id: uuidField.optional(), after: z.iso.datetime({ offset: true }) });

export const markNotificationSchema = z.object({ id: uuidField });
