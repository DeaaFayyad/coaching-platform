import { z } from "zod";
import { uuidField } from "./common";

export const HEADLINE_METRICS = ["strength", "consistency", "body", "nutrition", "habits"] as const;

export const EVENT_NAMES = [
  "hub_viewed", "then_vs_now_viewed", "milestone_seen", "recap_generated", "recap_released", "recap_shared",
  "coach_congrats_sent", "quick_log_completed", "journal_entry_created", "help_now_used", "checkin_submitted", "app_opened",
  "video_recorded", "video_published", "video_viewed", "video_completed", "video_reply_sent", "transcript_ready", "summary_approved",
] as const;

export const savePreferencesSchema = z.object({
  /** Required for a coach (whose client); ignored for a client (always themselves). */
  client_id: uuidField.optional(),
  main_goal: z.string().trim().max(160).nullable().optional(),
  headline_metrics: z.array(z.enum(HEADLINE_METRICS)).max(3).optional(),
  quick_log_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 19:30").optional(),
  quick_log_nudges: z.boolean().optional(),
  /** Only the client can turn this on; a coach's attempt is ignored. */
  training_time_nudge: z.boolean().optional(),
});

export const markSeenSchema = z.object({ keys: z.array(z.string().min(3).max(80)).min(1).max(100) });
export const pinNoteSchema = z.object({ client_id: uuidField, body: z.string().trim().min(1, "Write a short note").max(280, "Keep it under 280 characters"), milestone_key: z.string().max(80).optional() });
/** `sent` is false when the coach just clears it from the list without messaging. */
export const celebrateSchema = z.object({
  client_id: uuidField,
  key: z.string().min(3).max(80),
  /** Further milestones the same message covers (several records on one lift are shown as one). */
  also: z.array(z.string().min(3).max(80)).max(100).default([]),
  sent: z.boolean().default(true),
});

/** Small flat details only: a number, a flag or a short code. Never anything a person wrote. */
export const trackEventSchema = z.object({
  name: z.enum(EVENT_NAMES),
  client_id: uuidField.optional(),
  props: z.record(z.string().max(30), z.union([z.boolean(), z.number(), z.string().max(30)])).refine((p) => Object.keys(p).length <= 6, "Too many details").optional(),
});
