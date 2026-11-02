"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteClientAccount, LoginNotClosedError } from "@/lib/account/delete";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireCoach, requireUser } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { deleteAccountSchema, updateBrandingSchema, updateProfileSchema } from "@/lib/validation/account";

/** Display name and timezone. Role, email and consent are immutable to users (database triggers). */
export const updateProfile = formAction("updateProfile", updateProfileSchema, async ({ full_name, timezone }) => {
  const user = await requireUser();
  if (!user.profile) throw new UserError("Finish setting up your account first.");
  const supabase = await supabaseServer();
  const { error } = await supabase.from("profiles").update({ full_name, timezone }).eq("id", user.id);
  if (error) throw error;
  revalidatePath("/", "layout");
  return { message: "Saved." };
});

/** Business name and brand colour shown to a coach's clients. */
export const updateBranding = formAction("updateBranding", updateBrandingSchema, async ({ business_name, brand_colour }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("coaches")
    .update({ business_name: business_name ?? null, brand_colour: brand_colour.toLowerCase() })
    .eq("id", ctx.coach.id);
  if (error) throw error;
  revalidatePath("/", "layout");
  return { message: "Saved." };
});

/**
 * A client permanently deletes their own account and all their data. Asks for the email address to be typed back.
 * Only ever acts on the signed-in client: there is no id in the request to tamper with.
 */
export const deleteMyAccount = formAction("deleteMyAccount", deleteAccountSchema, async ({ confirm_email }) => {
  const ctx = await requireClient();
  const actual = (ctx.user.email ?? ctx.profile.email).trim().toLowerCase();
  if (confirm_email.trim().toLowerCase() !== actual) {
    throw new UserError("That doesn't match your email address.", { confirm_email: ["Type your email address exactly as shown above."] });
  }

  let loginNotClosed = false;
  try {
    await deleteClientAccount({ clientId: ctx.client.id, profileId: ctx.user.id, coachId: ctx.coach.id, clientName: ctx.client.full_name });
  } catch (e) {
    if (!(e instanceof LoginNotClosedError)) throw e;
    loginNotClosed = true;
  }

  // The session cookie is now useless either way; clear it here without calling the server (the user may be gone).
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);

  if (loginNotClosed) {
    throw new UserError("Your data has been deleted, but we couldn't close your login. Please contact your coach and we'll finish it. You've been signed out.");
  }
  redirect("/login?deleted=1");
});
