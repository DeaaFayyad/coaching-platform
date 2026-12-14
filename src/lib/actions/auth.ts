"use server";

import { redirect } from "next/navigation";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { homeFor, requireUser } from "@/lib/auth/session";
import { demoMode, getPublicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { forgotPasswordSchema, loginSchema, onboardingSchema, resetPasswordSchema, signupSchema } from "@/lib/validation/auth";
import { safeNextPath } from "@/lib/validation/common";
import { log } from "@/lib/logger";

const appUrl = () => getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

export const login = formAction("login", loginSchema, async ({ email, password, next }) => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  // A network/server failure is not the user's fault; say so rather than "wrong password".
  if (error && (!error.status || error.status >= 500)) {
    log.warn("login.service_unreachable", { code: error.code ?? error.name });
    throw new UserError("We couldn't reach the sign-in service. Please try again in a moment.");
  }
  // One generic message for every other failure so the form can't be used to discover which emails exist.
  if (error || !data.user) throw new UserError("Incorrect email or password.");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  const home = !profile ? "/onboarding" : profile.role === "coach" ? "/coach" : "/client";
  redirect(safeNextPath(next, home, profile?.role));
});

/**
 * Coach sign-up. Standard Supabase sign-up (with email confirmation if enabled in the project); the
 * `coach` role is only ever granted afterwards by completeOnboarding() running on the server.
 * Nothing from user_metadata is trusted for authorisation (DECISIONS.md D-007).
 */
export const signup = formAction("signup", signupSchema, async ({ full_name, business_name, email, password }) => {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${appUrl()}/auth/callback?next=/onboarding`,
      // Display-only hints used to prefill onboarding.
      data: { full_name, business_name: business_name ?? "" },
    },
  });
  if (error) {
    if (error.code === "weak_password") throw new UserError("That password is too easy to guess. Try a longer one.", { password: ["Choose a stronger password"] });
    log.warn("signup.failed", { code: error.code ?? "unknown" });
    throw new UserError("We couldn't create that account. If you already have one, try logging in.");
  }
  if (data.session) redirect("/onboarding");
  return { message: "Almost there: check your email and follow the link to confirm your address, then log in." };
});

/** Creates the coach profile for a signed-in user who doesn't have one yet. */
export const completeOnboarding = formAction("onboarding", onboardingSchema, async ({ full_name, business_name }) => {
  const user = await requireUser();
  if (user.profile) redirect(homeFor(user));
  if (!user.email) throw new UserError("Your account has no email address.");

  // Profiles have no INSERT policy for end users on purpose; creation is a server-only privilege.
  const admin = createAdminClient();
  const { error: profileError } = await admin.from("profiles").insert({ id: user.id, role: "coach", full_name, email: user.email });
  if (profileError) throw profileError;
  const { error: coachError } = await admin.from("coaches").insert({ id: user.id, business_name: business_name ?? null });
  if (coachError) {
    await admin.from("profiles").delete().eq("id", user.id);
    throw coachError;
  }
  redirect("/coach");
});

export async function logout() {
  const supabase = await supabaseServer();
  // Demo visitors share an account: the default would sign all of them out.
  await supabase.auth.signOut(demoMode() ? { scope: "local" } : undefined);
  redirect("/login");
}

export const requestPasswordReset = formAction("requestPasswordReset", forgotPasswordSchema, async ({ email }) => {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${appUrl()}/auth/callback?next=/reset-password`,
  });
  if (error) log.warn("password_reset.request_failed", { code: error.code ?? "unknown" });
  // Same response whether or not the address exists.
  return { message: "If that email has an account, a reset link is on its way." };
});

export const updatePassword = formAction("updatePassword", resetPasswordSchema, async ({ password }) => {
  const user = await requireUser();
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    log.warn("password_update.failed", { code: error.code ?? "unknown" });
    throw new UserError("We couldn't update your password. The reset link may have expired; request a new one.");
  }
  redirect(homeFor(user));
});
