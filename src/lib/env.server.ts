import "server-only";
import { z } from "zod";
import { EnvError } from "@/lib/env";

/** Empty strings in .env files should behave like "unset". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  CRON_SECRET: optional(z.string().min(16)),
  RESEND_API_KEY: optional(z.string().min(1)),
  EMAIL_FROM: z.string().min(3).default("FitnessApp <no-reply@example.com>"),
  ANTHROPIC_API_KEY: optional(z.string().min(1)),
  AI_MODEL: optional(z.string().min(1)),
  AI_MODEL_FAST: optional(z.string().min(1)),
  AI_PROVIDER: z.enum(["anthropic", "mock"]).default("anthropic"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

/** Validated server-only environment. Never import this from client code. */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new EnvError(parsed.error.issues.map((i) => String(i.path[0])));
  }
  cached = parsed.data;
  return cached;
}
