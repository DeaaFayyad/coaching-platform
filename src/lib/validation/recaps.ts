import { z } from "zod";
import { uuidField } from "./common";

export const recapIdSchema = z.object({ id: uuidField });
export const recapCaptionSchema = z.object({ id: uuidField, caption: z.string().trim().min(1, "Write a short caption").max(400, "Keep it under 400 characters"), ai_assisted: z.boolean().default(false) });
