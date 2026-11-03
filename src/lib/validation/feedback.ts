import { z } from "zod";
import { REACTION_KEYS } from "@/lib/feedback/spec";
import { uuidField } from "./common";

export const toggleReactionSchema = z.object({ session_id: uuidField, record_id: uuidField.nullish(), reaction: z.enum(REACTION_KEYS) });
export const commentOnSessionSchema = z.object({ session_id: uuidField, record_id: uuidField.nullish(), body: z.string().trim().min(1, "Write a comment first").max(500, "Keep it under 500 characters") });
export const deleteCommentSchema = z.object({ comment_id: uuidField });

export const readinessSchema = z.object({ sleep: z.number().int().min(1).max(3), soreness: z.number().int().min(1).max(3), energy: z.number().int().min(1).max(3) });
