/**
 * The public demo (DEMO_MODE=1, docs/deploy-demo.md). Plain values only, so scripts, tests and server code can all read them.
 */
export const DEMO_BANNER_TEXT = "Demo with fictional data. Nothing here is real.";

/** The two seeded people the "Try as" buttons sign in (scripts/seed/identity.ts makes them). */
export const DEMO_ACCOUNTS = {
  coach: "coach.demo@example.com",
  client: "mia.demo@example.com",
} as const;

export type DemoRole = keyof typeof DEMO_ACCOUNTS;

/** Only seeded demo people may hold a session in the demo. */
export const isDemoEmail = (email: string | null | undefined): boolean => /^[a-z0-9.]+\.demo@example\.com$/.test((email ?? "").toLowerCase());

const MB = 1024 * 1024;

/**
 * Upload limits in the demo. The server checks these before handing out an upload address, and `npm run demo:reset` sets
 * the same sizes on the demo project's storage buckets, which is what stops a direct upload.
 */
export const DEMO_UPLOADS = {
  recordingBytes: 25 * MB,
  coachRecordingSeconds: 120,
  replySeconds: 60,
  mediaBytes: 10 * MB,
  imageBytes: 3 * MB,
} as const;
