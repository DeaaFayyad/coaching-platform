"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteClientAccount, LoginNotClosedError } from "@/lib/account/delete";
import { rethrowDb } from "@/lib/actions/db-errors";
import { log } from "@/lib/logger";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireCoach, requireUser } from "@/lib/auth/session";
import { isLogoPathFor, LOGO_BUCKET } from "@/lib/brand/logo";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { z } from "zod";
import { processVideoDeletions } from "@/lib/video/store";
import { changePasswordSchema, deleteAccountSchema, setLogoSchema, updateBrandingSchema, updateProfileSchema } from "@/lib/validation/account";

/** Display name and timezone. Role, email and consent are immutable to users (database triggers). */
export const updateProfile = formAction("updateProfile", updateProfileSchema, async ({ full_name, timezone, email_summary }) => {
  const user = await requireUser();
  if (!user.profile) throw new UserError("Finish setting up your account first.");
  const supabase = await supabaseServer();
  const { error } = await supabase.from("profiles").update({ full_name, timezone, email_summary }).eq("id", user.id);
  if (error) throw error;
  revalidatePath("/", "layout");
  return { message: "Saved." };
});

/** Business name, short display name and brand colour shown to a coach's clients. */
export const updateBranding = formAction("updateBranding", updateBrandingSchema, async ({ business_name, short_name, brand_colour }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("coaches")
    .update({ business_name: business_name ?? null, short_name: short_name ?? null, brand_colour: brand_colour.toLowerCase() })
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
  // Their videos went with their records; ask the video provider to remove its copies now (the daily job retries).
  await processVideoDeletions().catch(() => undefined);

  // The session cookie is now useless either way; clear it here without calling the server (the user may be gone).
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);

  if (loginNotClosed) {
    throw new UserError("Your data has been deleted, but we couldn't close your login. Please contact your coach and we'll finish it. You've been signed out.");
  }
  redirect("/login?deleted=1");
});

/**
 * Save the logo the browser has just uploaded (already re-encoded, into the coach's own folder of the public `branding`
 * bucket). The path must be exactly the shape the uploader makes; the database and storage policies enforce the folder too.
 */
export const setLogo = jsonAction("setLogo", setLogoSchema, async ({ path }) => {
  const ctx = await requireCoach();
  if (!isLogoPathFor(ctx.coach.id, path)) throw new UserError("That upload isn't yours.");
  const supabase = await supabaseServer();
  const { data: exists } = await supabase.storage.from(LOGO_BUCKET).exists(path);
  if (!exists) throw new UserError("The upload didn't finish. Please try again.");
  const previous = ctx.coach.logo_path;
  const { error } = await supabase.from("coaches").update({ logo_path: path }).eq("id", ctx.coach.id);
  if (error) rethrowDb(error);
  if (previous && previous !== path) await supabase.storage.from(LOGO_BUCKET).remove([previous]);
  revalidatePath("/", "layout");
});

export const removeLogo = jsonAction("removeLogo", z.object({}), async () => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const previous = ctx.coach.logo_path;
  const { error } = await supabase.from("coaches").update({ logo_path: null }).eq("id", ctx.coach.id);
  if (error) rethrowDb(error);
  if (previous) await supabase.storage.from(LOGO_BUCKET).remove([previous]);
  revalidatePath("/", "layout");
});

/** Change the password while signed in. Stays on the page (the reset-link flow is for people who are locked out). */
export const changePassword = formAction("changePassword", changePasswordSchema, async ({ password }) => {
  await requireUser();
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    log.warn("password_change.failed", { code: error.code ?? "unknown" });
    throw new UserError("We couldn't change your password. If you've been signed in a while, log out, log in again and retry.");
  }
  return { message: "Password changed." };
});
