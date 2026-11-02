import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateInviteToken, inviteExpiry } from "@/lib/auth/invite-token";
import type { Database, Tables } from "@/lib/db/types";
import { appName, getPublicEnv } from "@/lib/env";
import { log } from "@/lib/logger";
import { getEmailProvider } from "@/lib/notifications/email";
import { inviteEmail, type EmailBrand } from "@/lib/notifications/templates";

export interface IssuedInvite {
  url: string;
  emailSent: boolean;
}

/**
 * Revokes any pending invite for the client, creates a fresh single-use one, and emails it.
 * Runs with the coach's own (RLS-scoped) client: a coach can only invite their own clients.
 */
export async function issueInvite(
  supabase: SupabaseClient<Database>,
  params: { coachId: string; coachName: string; brand?: EmailBrand; client: Pick<Tables<"clients">, "id" | "full_name" | "email" | "profile_id"> },
): Promise<IssuedInvite> {
  const { coachId, coachName, client, brand } = params;
  if (client.profile_id) throw new Error("client_already_joined");

  const { error: revokeError } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("client_id", client.id)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (revokeError) throw revokeError;

  const { token, hash } = generateInviteToken();
  const { error } = await supabase.from("invites").insert({
    client_id: client.id,
    coach_id: coachId,
    email: client.email,
    token_hash: hash,
    expires_at: inviteExpiry().toISOString(),
  });
  if (error) throw error;

  const url = `${getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/invite/${token}`;
  const result = await getEmailProvider().send(
    inviteEmail({
      to: client.email,
      appName: appName(),
      coachName,
      clientFirstName: client.full_name.split(/\s+/)[0] ?? client.full_name,
      link: url,
      brand,
    }),
  );
  if (!result.ok) log.info("invite.email_not_sent", { reason: result.reason });
  return { url, emailSent: result.ok };
}
