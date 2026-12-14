import { z } from "zod";

/**
 * Public (browser-safe) environment. Safe to import from client components.
 * Next.js only inlines `process.env.NEXT_PUBLIC_*` when each variable is referenced literally,
 * so every key is read by name below rather than by iterating `process.env`.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_APP_NAME: z.string().min(1),
  NEXT_PUBLIC_FEATURE_BARCODE: z.enum(["0", "1"]),
});

export type PublicEnv = z.infer<typeof publicSchema>;

function readPublic() {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || "FitnessApp",
    NEXT_PUBLIC_FEATURE_BARCODE: process.env.NEXT_PUBLIC_FEATURE_BARCODE || "1",
  };
}

export class EnvError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Invalid or missing environment variables: ${missing.join(", ")}`);
    this.name = "EnvError";
  }
}

/** Returns the validated public env, or `null` if Supabase isn't configured yet. */
export function getPublicEnvOrNull(): PublicEnv | null {
  const parsed = publicSchema.safeParse(readPublic());
  return parsed.success ? parsed.data : null;
}

export function getPublicEnv(): PublicEnv {
  const parsed = publicSchema.safeParse(readPublic());
  if (!parsed.success) {
    throw new EnvError(parsed.error.issues.map((i) => String(i.path[0])));
  }
  return parsed.data;
}

export function isSupabaseConfigured(): boolean {
  return getPublicEnvOrNull() !== null;
}

/** App display name; safe on server and client, never throws. */
export function appName(): string {
  return process.env.NEXT_PUBLIC_APP_NAME || "FitnessApp";
}

export function barcodeFeatureEnabled(): boolean {
  // On unless explicitly turned off with NEXT_PUBLIC_FEATURE_BARCODE=0 (D-111).
  return process.env.NEXT_PUBLIC_FEATURE_BARCODE !== "0";
}

/**
 * The public demo (docs/deploy-demo.md): fictional data on its own database, with everything that reaches the outside world
 * switched off. Read on the server only.
 */
export function demoMode(): boolean {
  const set = process.env.DEMO_MODE?.trim().toLowerCase();
  return set === "1" || set === "true";
}

/**
 * Whether exercise pictures are shown. Their rights are not settled (docs/exercise-data.md), so unless EXERCISE_IMAGES_ENABLED says
 * otherwise they are on in development and off in production and in the demo. Read on the server only.
 */
export function exerciseImagesEnabled(): boolean {
  const set = process.env.EXERCISE_IMAGES_ENABLED?.trim().toLowerCase();
  if (set === "1" || set === "true") return true;
  if (set === "0" || set === "false") return false;
  return process.env.NODE_ENV !== "production" && !demoMode();
}

/** Public base URL of the app (no trailing slash), for links in emails. Never throws. */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}
