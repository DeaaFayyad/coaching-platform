import { z } from "zod";
import { THEMES } from "./themes";

/**
 * What the model may return, per feature. The length limits live here (and are enforced on every reply) but are
 * stripped from the schema sent to the API, whose structured-output subset has no length keywords (see wire.ts).
 * No field is a free number: nothing here lets the model state a calorie, macro or load.
 */
export const ATTENTION_CATEGORIES = ["injury", "disordered_eating", "self_harm", "other"] as const;

const line = (max: number) => z.string().trim().min(1).max(max);

export const briefSchema = z.object({
  headline: line(200),
  wins: z.array(line(160)).max(3),
  struggles: z.array(line(160)).max(3),
  needs_attention: z.array(z.enum(ATTENTION_CATEGORIES)).max(4),
  /** For each flagged category: the client's own words it points to and why, in one plain sentence. Older briefs have none. */
  attention_notes: z.array(z.object({ category: z.enum(ATTENTION_CATEGORIES), quote: line(200), why: line(200) })).max(4).default([]),
  talking_point: z.string().trim().max(240).nullable(),
  themes: z.array(z.enum(THEMES)).max(4),
  sentiment: z.enum(["positive", "neutral", "negative"]),
});
export type Brief = z.infer<typeof briefSchema>;

export const riskReasonSchema = z.object({ reason: line(240) });
export type RiskReason = z.infer<typeof riskReasonSchema>;

export const replyDraftSchema = z.object({ draft: line(900) });
export type ReplyDraft = z.infer<typeof replyDraftSchema>;

export const digestSchema = z.object({
  headline: line(160),
  wins: z.array(line(140)).max(3),
  focus: z.array(line(140)).max(2),
});
export type DigestText = z.infer<typeof digestSchema>;

/** The week as the coach would tell it: what went well, what got in the way, one thing worth asking about. */
export const weekStorySchema = z.object({ story: line(560) });
export type WeekStory = z.infer<typeof weekStorySchema>;

/** Kind, specific questions the coach may send (never sent automatically). */
export const questionsSchema = z.object({ questions: z.array(line(200)).min(1).max(3) });
export type Questions = z.infer<typeof questionsSchema>;

export const congratsSchema = z.object({ draft: line(320) });
export type Congrats = z.infer<typeof congratsSchema>;

export const recapCaptionSchema = z.object({ caption: line(300) });
export type RecapCaption = z.infer<typeof recapCaptionSchema>;

/** Drafted notes for a recorded review. A chapter points at a numbered transcript line; code turns that into a time. */
export const videoSummarySchema = z.object({
  title: line(100),
  summary: z.array(line(200)).min(1).max(5),
  action_items: z.array(line(160)).max(5),
  chapters: z.array(z.object({ line: z.number().int().min(1), title: line(60) })).max(8),
});
export type VideoSummary = z.infer<typeof videoSummarySchema>;

export const citationSchema = z.object({ kind: z.enum(["client", "check_in"]), id: z.string().trim().min(1).max(64) });

export const askAnswerSchema = z.object({
  could_answer: z.boolean(),
  answer_markdown: line(2500),
  citations: z.array(citationSchema).max(12),
});
export type AskAnswer = z.infer<typeof askAnswerSchema>;
