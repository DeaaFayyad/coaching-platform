import "server-only";
import { z } from "zod";
import { demoMode, EnvError } from "@/lib/env";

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
  /** "0" switches off server-side refusal fallback (on by default for models that support it). */
  AI_REFUSAL_FALLBACK: optional(z.enum(["0", "1"])),
  /** Deployment ceilings: a coach can tighten their own limits below these, never above. */
  AI_MAX_REQUESTS_PER_HOUR: optional(z.coerce.number().int().positive().max(100000)),
  AI_MAX_REQUESTS_PER_DAY: optional(z.coerce.number().int().positive().max(1000000)),
  AI_MAX_MONTHLY_TOKENS: optional(z.coerce.number().int().positive()),
  /** Video check-ins (PLAN-v4). All optional: see .env.example for what an unset VIDEO_PROVIDER means. */
  VIDEO_PROVIDER: optional(z.enum(["mux", "mock"])),
  MUX_TOKEN_ID: optional(z.string().min(1)),
  MUX_TOKEN_SECRET: optional(z.string().min(1)),
  MUX_SIGNING_KEY_ID: optional(z.string().min(1)),
  MUX_SIGNING_PRIVATE_KEY: optional(z.string().min(1)),
  MUX_WEBHOOK_SECRET: optional(z.string().min(1)),
  MUX_PLAYBACK_RESTRICTION_ID: optional(z.string().min(1)),
  STT_PROVIDER: optional(z.enum(["mock", "assemblyai"])),
  ASSEMBLYAI_API_KEY: optional(z.string().min(1)),
  VIDEO_MOCK_DIR: optional(z.string().min(1)),
  VIDEO_MOCK_PROCESSING_MS: optional(z.coerce.number().int().min(0).max(60000)),
});

export type ServerEnv = z.infer<typeof serverSchema>;

/** What DEMO_MODE forces: stand-in AI, video and transcripts, and no email. */
const DEMO_OVERRIDES: Partial<ServerEnv> = {
  AI_PROVIDER: "mock",
  ANTHROPIC_API_KEY: undefined,
  VIDEO_PROVIDER: "mock",
  MUX_TOKEN_ID: undefined,
  MUX_TOKEN_SECRET: undefined,
  MUX_SIGNING_KEY_ID: undefined,
  MUX_SIGNING_PRIVATE_KEY: undefined,
  MUX_WEBHOOK_SECRET: undefined,
  MUX_PLAYBACK_RESTRICTION_ID: undefined,
  STT_PROVIDER: "mock",
  ASSEMBLYAI_API_KEY: undefined,
  RESEND_API_KEY: undefined,
};

let cached: ServerEnv | undefined;

/** Validated server-only environment. Never import this from client code. */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new EnvError(parsed.error.issues.map((i) => String(i.path[0])));
  }
  // The public demo never reaches an outside service, whatever keys its host happens to hold.
  cached = demoMode() ? { ...parsed.data, ...DEMO_OVERRIDES } : parsed.data;
  return cached;
}
