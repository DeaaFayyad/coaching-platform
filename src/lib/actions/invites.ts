"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { hashInviteToken } from "@/lib/auth/invite-token";
import { requireCoach } from "@/lib/auth/session";
import { PRIVACY_NOTICE_VERSION } from "@/lib/config";
import { logoPublicUrl } from "@/lib/brand/logo";
import { issueInvite } from "@/lib/invites/issue";
import { log } from "@/lib/logger";
import { todayIn } from "@/lib/format/au";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { acceptInviteSchema } from "@/lib/validation/auth";
import { clientIdSchema, createClientSchema } from "@/lib/validation/clients";

/** The coach's logo and colour for the emails their clients get. */
const emailBrand = (c: { coach: { business_name: string | null; brand_colour: string; logo_path: string | null }; profile: { full_name: string } }) => ({
  logoUrl: logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, c.coach.logo_path),
  colour: c.coach.brand_colour,
  name: c.coach.business_name || c.profile.full_name,
});

const coachDisplayName = (c: { coach: { business_name: string | null }; profile: { full_name: string } }) =>
  c.coach.business_name || c.profile.full_name;

export interface AddClientResult {
  clientId: string;
  inviteUrl: string;
  emailSent: boolean;
  /** What happened to the email, in words the coach can act on. */
  deliveryMessage: string;
}

export const addClient = formAction<typeof createClientSchema, AddClientResult>(
  "addClient",
  createClientSchema,
  async (input) => {
    const ctx = await requireCoach();
    const supabase = await supabaseServer();

    const { data: client, error } = await supabase
      .from("clients")
      .insert({
        coach_id: ctx.coach.id,
        full_name: input.full_name,
        email: input.email,
        goal_text: input.goal_text ?? null,
        goal_type: input.goal_type,
        start_date: input.start_date ?? todayIn(ctx.profile.timezone),
        height_cm: input.height_cm ?? null,
      })
      .select("id, full_name, email, profile_id")
      .single();
    if (error) {
      if (error.code === "23505") throw new UserError("You already have a client with that email.", { email: ["Already a client"] });
      throw error;
    }

    if (input.tags.length > 0) {
      const { error: tagError } = await supabase.from("client_private").update({ tags: input.tags }).eq("client_id", client.id);
      if (tagError) throw tagError;
    }

    const invite = await issueInvite(supabase, { coachId: ctx.coach.id, coachName: coachDisplayName(ctx), brand: emailBrand(ctx), client });
    revalidatePath("/coach/clients");
    revalidatePath("/coach");
    return {
      message: invite.emailSent ? "Client added and invite emailed." : "Client added. The invite wasn't emailed: copy the link below and send it yourself.",
      data: { clientId: client.id, inviteUrl: invite.url, emailSent: invite.emailSent, deliveryMessage: invite.message },
    };
  },
);

async function pendingClient(supabase: Awaited<ReturnType<typeof supabaseServer>>, clientId: string) {
  const { data: client, error } = await supabase.from("clients").select("id, full_name, email, profile_id").eq("id", clientId).maybeSingle();
  if (error) throw error;
  if (!client) throw new UserError("Client not found.");
  if (client.profile_id) throw new UserError("This client has already joined.");
  return client;
}

/** A new link, emailed. The old link stops working. */
export const resendInvite = formAction<typeof clientIdSchema, AddClientResult>("resendInvite", clientIdSchema, async ({ client_id }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const client = await pendingClient(supabase, client_id);
  const invite = await issueInvite(supabase, { coachId: ctx.coach.id, coachName: coachDisplayName(ctx), brand: emailBrand(ctx), client });
  revalidatePath(`/coach/clients/${client_id}`);
  revalidatePath("/coach/clients");
  return {
    message: invite.emailSent ? "New invite emailed." : "New invite created, but not emailed.",
    data: { clientId: client.id, inviteUrl: invite.url, emailSent: invite.emailSent, deliveryMessage: invite.message },
  };
});

/**
 * A new link and NO email: for sending through your own message, or when email isn't set up. The link can only be shown now
 * (only its hash is kept), so this is how a coach gets one for a client who is already waiting. The old link stops working.
 */
export const createInviteLink = formAction<typeof clientIdSchema, AddClientResult>("createInviteLink", clientIdSchema, async ({ client_id }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const client = await pendingClient(supabase, client_id);
  const invite = await issueInvite(supabase, { coachId: ctx.coach.id, coachName: coachDisplayName(ctx), brand: emailBrand(ctx), sendEmail: false, client });
  revalidatePath(`/coach/clients/${client_id}`);
  return { message: "New link ready.", data: { clientId: client.id, inviteUrl: invite.url, emailSent: false, deliveryMessage: invite.message } };
});

export const revokeInvite = formAction("revokeInvite", clientIdSchema, async ({ client_id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("client_id", client_id)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (error) throw error;
  revalidatePath(`/coach/clients/${client_id}`);
  revalidatePath("/coach/clients");
  return { message: "Invite revoked." };
});

/**
 * Public action: a client sets a password from their invite link.
 * The invite is *claimed* atomically first (single use), then the auth user, profile and link are
 * created with the service role; any failure after the claim releases it again.
 */
export const acceptInvite = formAction("acceptInvite", acceptInviteSchema, async ({ token, password }) => {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data: invite } = await admin
    .from("invites")
    .update({ accepted_at: nowIso })
    .eq("token_hash", hashInviteToken(token))
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .select("id, client_id, email")
    .maybeSingle();
  if (!invite) {
    throw new UserError("This invitation link is invalid, has expired, or has already been used. Ask your coach to send a new one.");
  }

  const release = async () => {
    await admin.from("invites").update({ accepted_at: null }).eq("id", invite.id);
  };

  const { data: client } = await admin.from("clients").select("id, full_name, profile_id").eq("id", invite.client_id).maybeSingle();
  if (!client || client.profile_id) {
    await release();
    throw new UserError("This invitation is no longer valid. Ask your coach to send a new one.");
  }

  // The emailed link proves the recipient controls this address, so the email is marked confirmed.
  const created = await admin.auth.admin.createUser({ email: invite.email, password, email_confirm: true });
  if (created.error || !created.data.user) {
    await release();
    if (created.error?.code === "email_exists") {
      throw new UserError("That email address already has an account. Please contact your coach.");
    }
    if (created.error?.code === "weak_password") {
      throw new UserError("That password is too easy to guess. Try a longer one.", { password: ["Choose a stronger password"] });
    }
    log.error("invite.accept.create_user_failed", { code: created.error?.code ?? "unknown" });
    throw new UserError("We couldn't set up your account. Please try again.");
  }
  const userId = created.data.user.id;

  const rollback = async () => {
    await admin.auth.admin.deleteUser(userId); // cascades to the profile
    await release();
  };

  const { error: profileError } = await admin.from("profiles").insert({
    id: userId,
    role: "client",
    full_name: client.full_name,
    email: invite.email,
    consented_at: nowIso,
    privacy_notice_version: PRIVACY_NOTICE_VERSION,
  });
  if (profileError) {
    await rollback();
    log.error("invite.accept.profile_failed", { code: profileError.code });
    throw new UserError("We couldn't set up your account. Please try again.");
  }

  const { error: linkError } = await admin.from("clients").update({ profile_id: userId }).eq("id", client.id);
  if (linkError) {
    await rollback();
    log.error("invite.accept.link_failed", { code: linkError.code });
    throw new UserError("We couldn't set up your account. Please try again.");
  }

  const supabase = await supabaseServer();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: invite.email, password });
  if (signInError) redirect("/login");
  redirect("/client");
});
