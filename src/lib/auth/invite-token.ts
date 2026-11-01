import { createHash, randomBytes } from "node:crypto";

export const INVITE_TTL_DAYS = 14;

/** Raw tokens only ever exist in the invite link; the database stores the sha256 of the token. */
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInviteToken(token) };
}

export function inviteExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000);
}

export type InviteState = "pending" | "accepted" | "revoked" | "expired";

export function inviteState(invite: { accepted_at: string | null; revoked_at: string | null; expires_at: string }, now: Date = new Date()): InviteState {
  if (invite.accepted_at) return "accepted";
  if (invite.revoked_at) return "revoked";
  if (new Date(invite.expires_at).getTime() <= now.getTime()) return "expired";
  return "pending";
}
