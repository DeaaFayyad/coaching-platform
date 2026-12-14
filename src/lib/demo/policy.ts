/**
 * What the public demo refuses, and how hard it limits the rest. One table, keyed by the name each server action is
 * registered under (formAction / jsonAction), so there is a single place to read. policy.test.ts fails if a name listed
 * here stops existing, so renaming an action can't quietly unblock it.
 */
import { plural } from "@/lib/format/plural";
import { DEMO_UPLOADS } from "./constants";

const PASSWORDS = "Passwords can't be changed in the demo.";
const ACCOUNTS = "Creating accounts is switched off in the demo.";
const INVITES = "Adding and inviting clients is switched off in the demo.";

export const DEMO_BLOCKED: Record<string, string> = {
  login: "The demo doesn't use passwords. Choose “Try as coach” or “Try as client”.",
  signup: ACCOUNTS,
  onboarding: ACCOUNTS,
  requestPasswordReset: PASSWORDS,
  updatePassword: PASSWORDS,
  changePassword: PASSWORDS,
  deleteMyAccount: "Account deletion is switched off in the demo.",
  addClient: INVITES,
  resendInvite: INVITES,
  createInviteLink: INVITES,
  acceptInvite: INVITES,
  // The logo bucket is public: an upload would be a public file on someone else's site.
  setLogo: "Logo uploads are switched off in the demo.",
};

export type DemoCategory = "signin" | "ai" | "video" | "upload" | "export" | "write";

const CATEGORIES: Record<string, DemoCategory> = {
  demoSignIn: "signin",
  generateBrief: "ai",
  draftReply: "ai",
  weekStory: "ai",
  clarifyingQuestions: "ai",
  congratsDraft: "ai",
  recapCaptionAi: "ai",
  askData: "ai",
  explainRisk: "ai",
  generateDigests: "ai",
  draftVideoSummary: "ai",
  beginVideoUpload: "video",
  beginMediaUpload: "upload",
  beginRequestUpload: "upload",
  registerPhoto: "upload",
};

export const DEMO_CATEGORY_NAMES = Object.keys(CATEGORIES);
export const demoCategory = (action: string): DemoCategory => CATEGORIES[action] ?? "write";

/** [how many, per how many seconds], for one visitor and for everyone together. */
export const DEMO_RATE_LIMITS: Record<DemoCategory, { visitor: [number, number]; everyone: [number, number] }> = {
  signin: { visitor: [10, 600], everyone: [600, 3600] },
  ai: { visitor: [20, 3600], everyone: [600, 86400] },
  video: { visitor: [6, 3600], everyone: [60, 86400] },
  upload: { visitor: [20, 3600], everyone: [300, 86400] },
  export: { visitor: [3, 3600], everyone: [100, 86400] },
  // Ordinary saving and polling. Counted in this server's memory only, so it costs no database round trip.
  write: { visitor: [180, 60], everyone: [3000, 60] },
};

const tooBig = (bytes: number) => `The demo only takes files up to ${Math.round(bytes / (1024 * 1024))} MB.`;

/** Why this upload is too large for the demo, or null. `input` is the action's already validated input. */
export function demoSizeProblem(action: string, input: unknown): string | null {
  const { bytes, duration_s } = (input ?? {}) as { bytes?: unknown; duration_s?: unknown };
  if (action === "beginVideoUpload") {
    if (typeof duration_s === "number" && duration_s > DEMO_UPLOADS.coachRecordingSeconds + 5) return `The demo only takes recordings up to ${plural(DEMO_UPLOADS.coachRecordingSeconds / 60, "minute")}.`;
    if (typeof bytes === "number" && bytes > DEMO_UPLOADS.recordingBytes) return tooBig(DEMO_UPLOADS.recordingBytes);
  }
  if ((action === "beginMediaUpload" || action === "beginRequestUpload") && typeof bytes === "number" && bytes > DEMO_UPLOADS.mediaBytes) return tooBig(DEMO_UPLOADS.mediaBytes);
  return null;
}
