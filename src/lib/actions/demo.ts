"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { DEMO_ACCOUNTS } from "@/lib/demo/constants";
import { demoMode } from "@/lib/env";
import { log } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as supabaseServer } from "@/lib/supabase/server";

const NOT_READY = "The demo is being reset. Please try again in a few minutes.";

/**
 * "Try as coach" and "Try as client". Only in DEMO_MODE, and only ever for the two seeded demo people: the visitor picks a
 * role, never an address. No password is involved (a one-time sign-in token is made and spent on the server), so a visitor
 * who finds a way to change the demo account's password can't lock the next one out. Rate limited by the demo gate.
 */
export const demoSignIn = formAction("demoSignIn", z.object({ role: z.enum(["coach", "client"]) }), async ({ role }) => {
  if (!demoMode()) notFound();
  const email = DEMO_ACCOUNTS[role];
  const admin = createAdminClient();

  // Never ask for a link for someone who isn't there: the sign-in service could create them.
  const { data: seeded } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (!seeded) throw new UserError(NOT_READY);

  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) {
    log.warn("demo.sign_in_failed", { step: "link", code: error?.code ?? "unknown" });
    throw new UserError(NOT_READY);
  }
  const supabase = await supabaseServer();
  const verified = await supabase.auth.verifyOtp({ type: "email", token_hash: data.properties.hashed_token });
  if (verified.error) {
    log.warn("demo.sign_in_failed", { step: "verify", code: verified.error.code ?? "unknown" });
    throw new UserError(NOT_READY);
  }
  redirect(role === "coach" ? "/coach" : "/client");
});
