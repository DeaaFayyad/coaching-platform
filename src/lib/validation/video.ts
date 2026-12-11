import { z } from "zod";
import { VIDEO_LIMITS } from "@/lib/config";
import { uuidField } from "./common";

const title = z.string().trim().max(120, "Keep the title under 120 characters");
const note = z.string().trim().max(2000, "Keep the note under 2,000 characters");

export const beginVideoSchema = z.object({
  /** Retrying: the video whose upload didn't finish. */
  video_id: uuidField.optional(),
  /** Coaches say which client; a client is always themselves. */
  client_id: uuidField.optional(),
  checkin_id: uuidField.optional(),
  parent_id: uuidField.optional(),
  request_id: uuidField.optional(),
  media: z.enum(["video", "audio"]).default("video"),
  mime_type: z.string().min(1).max(100),
  bytes: z.number().int().min(1).max(VIDEO_LIMITS.maxBytes, "That recording is too large to upload."),
  duration_s: z.number().min(0).max(VIDEO_LIMITS.maxCoachSeconds + VIDEO_LIMITS.graceSeconds),
});

export const videoIdSchema = z.object({ video_id: uuidField });

export const publishVideoSchema = z.object({ video_id: uuidField, title: title.optional(), note: note.optional() });

export const videoDetailsSchema = z.object({
  video_id: uuidField,
  title: title.optional(),
  note: note.optional(),
  trim_start_s: z.number().min(0).max(VIDEO_LIMITS.maxCoachSeconds).nullable().optional(),
  trim_end_s: z.number().min(0.1).max(VIDEO_LIMITS.maxCoachSeconds + VIDEO_LIMITS.graceSeconds).nullable().optional(),
  /** False takes back an earlier "publish when it's ready" (the sender chose a draft on a second try). */
  publish_when_ready: z.boolean().optional(),
});

export const videoChaptersSchema = z.object({
  video_id: uuidField,
  chapters: z
    .array(
      z.object({
        start_s: z.number().min(0).max(VIDEO_LIMITS.maxCoachSeconds + VIDEO_LIMITS.graceSeconds),
        title: z.string().trim().min(1).max(80),
        data_ref: z.object({ kind: z.enum(["weight_trend", "strength_prs", "consistency", "nutrition"]) }).nullable(),
      }),
    )
    .max(40),
});


const moment = z.number().min(0).max(VIDEO_LIMITS.maxCoachSeconds + VIDEO_LIMITS.graceSeconds);

export const watchProgressSchema = z.object({ video_id: uuidField, position_s: moment, watched_s: moment });
export const videoCommentSchema = z.object({ video_id: uuidField, t_s: moment, body: z.string().trim().min(1, "Write a comment first").max(1000, "Keep it under 1,000 characters") });
export const videoCommentIdSchema = z.object({ comment_id: uuidField });
export const transcriptSchema = z.object({
  video_id: uuidField,
  cues: z.array(z.object({ start: moment, end: moment, text: z.string().max(500, "Keep each line under 500 characters") })).min(1).max(2000),
});

export type BeginVideoInput = z.input<typeof beginVideoSchema>;
