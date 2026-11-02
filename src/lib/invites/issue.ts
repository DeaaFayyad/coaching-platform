import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateInviteToken, inviteExpiry } from "@/lib/auth/invite-token";
import type { Database, Tables } from "@/lib/db/types";
import { appName, getPublicEnv } from "@/lib/env";
import { log } from "@/lib/logger";
import { getEmailProvider } from "@/lib/notifications/email";
import { inviteEmail, type EmailBrand } from "@/lib/notifications/templates";
import { deliveryFromProvider, deliveryMessage, type InviteDelivery } from "./delivery";

export interface IssuedInvite {
  url: string;
  emailSent: boolean;
  delivery: InviteDelivery;
  /** A sentence for the coach: what happened and, if it didn't work, what to do. */
  message: string;
}

/**
 * Revokes any pending invite for the client, creates a fresh single-use one, and emails it.
 * Runs with the coach's own (RLS-scoped) client: a coach can only invite their own clients.
 */
export async function issueInvite(
  supabase: SupabaseClient<Database>,
  params: { coachId: string; coachName: string; brand?: EmailBrand; /** false: make the link only, send nothing. */ sendEmail?: boolean; client: Pick<Tables<"clients">, "id" | "full_name" | "email" | "profile_id"> },
): Promise<IssuedInvite> {
  const { coachId, coachName, client, brand, sendEmail = true } = params;
  if (client.profile_id) throw new Error("client_already_joined");

  const { error: revokeError } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("client_id", client.id)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (revokeError) throw revokeError;

  const { token, hash } = generateInviteToken();
  const { data: invite, error } = await supabase
    .from("invites")
    .insert({
      client_id: client.id,
      coach_id: coachId,
      email: client.email,
      token_hash: hash,
      expires_at: inviteExpiry().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw error;

  const url = `${getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/invite/${token}`;
  let delivery: InviteDelivery = "link_only";
  let detail: string | null = null;
  if (sendEmail) {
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
    ({ delivery, detail } = deliveryFromProvider(result));
    if (!result.ok) log.info("invite.email_not_sent", { reason: result.reason });
  }
  // Remember how it went, so the client page can still say so after the link has gone from the screen. Best effort.
  const { error: noteError } = await supabase.from("invites").update({ delivery, delivery_detail: detail, delivered_at: new Date().toISOString() }).eq("id", invite.id);
  if (noteError) log.error("invite.delivery_not_recorded", { code: noteError.code });
  return { url, emailSent: delivery === "sent", delivery, message: deliveryMessage(delivery, detail, client.email) };
}
