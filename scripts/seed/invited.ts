/**
 * One client who has been invited but has not joined yet, with a working invite link printed at the end of the seed.
 * Without this, a reset leaves nothing to try the invite flow on. The email address is never deliverable.
 */
import { generateInviteToken, inviteExpiry } from "../../src/lib/auth/invite-token";
import { addDays, type YMD } from "../../src/lib/format/au";
import { DEMO_DOMAIN } from "./identity";
import type { SeedContext } from "./types";

export const INVITED = { fullName: "Sam Rivera", email: `sam.rivera.invited@${DEMO_DOMAIN}`, goalText: "Build a regular routine" } as const;

export async function seedInvited(ctx: SeedContext, coachId: string, today: YMD): Promise<{ clientId: string; inviteUrl: string }> {
  const { admin } = ctx;
  const row = { coach_id: coachId, full_name: INVITED.fullName, email: INVITED.email, status: "active" as const, goal_text: INVITED.goalText, goal_type: "maintain" as const, start_date: addDays(today, 0) };

  const { data: found, error: findError } = await admin.from("clients").select("id").eq("coach_id", coachId).eq("email", INVITED.email).maybeSingle();
  if (findError) throw new Error(`clients: ${findError.message}`);
  let clientId = found?.id;
  if (clientId) {
    const { error } = await admin.from("clients").update(row).eq("id", clientId);
    if (error) throw new Error(`clients: ${error.message}`);
  } else {
    const { data, error } = await admin.from("clients").insert(row).select("id").single();
    if (error) throw new Error(`clients: ${error.message}`);
    clientId = data.id;
  }

  // A fresh link every run; the earlier ones stop working, as they do in the app.
  const { error: clearError } = await admin.from("invites").delete().eq("client_id", clientId);
  if (clearError) throw new Error(`invites: ${clearError.message}`);
  const { token, hash } = generateInviteToken();
  const { error } = await admin.from("invites").insert({ client_id: clientId, coach_id: coachId, email: INVITED.email, token_hash: hash, expires_at: inviteExpiry().toISOString(), delivery: "link_only", delivered_at: new Date().toISOString() });
  if (error) throw new Error(`invites: ${error.message}`);

  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return { clientId, inviteUrl: `${base}/invite/${token}` };
}
