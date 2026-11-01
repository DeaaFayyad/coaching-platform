import "server-only";
import { hashInviteToken, inviteState, type InviteState } from "@/lib/auth/invite-token";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeBrand } from "@/lib/brand/contrast";

export interface InvitePreview {
  state: InviteState | "unknown";
  clientFirstName?: string;
  coachName?: string;
  brandColour?: string;
}

/**
 * Public (pre-login) look-up of an invite link, for the accept page. Uses the service role because
 * the visitor has no session; it exposes only the first name and the coach's public branding.
 */
export async function lookupInvite(token: string): Promise<InvitePreview> {
  if (!isSupabaseConfigured() || token.length < 20 || token.length > 100) return { state: "unknown" };
  const admin = createAdminClient();
  const { data: invite, error } = await admin
    .from("invites")
    .select("accepted_at, revoked_at, expires_at, client_id, coach_id")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  // A failed query is an outage, not "no such invite": let the route's error boundary show it.
  if (error) throw error;
  if (!invite) return { state: "unknown" };

  const [{ data: client }, { data: coach }, { data: coachProfile }] = await Promise.all([
    admin.from("clients").select("full_name").eq("id", invite.client_id).maybeSingle(),
    admin.from("coaches").select("business_name, brand_colour").eq("id", invite.coach_id).maybeSingle(),
    admin.from("profiles").select("full_name").eq("id", invite.coach_id).maybeSingle(),
  ]);

  return {
    state: inviteState(invite),
    clientFirstName: client?.full_name.split(/\s+/)[0],
    coachName: coach?.business_name || coachProfile?.full_name || "Your coach",
    brandColour: safeBrand(coach?.brand_colour),
  };
}
