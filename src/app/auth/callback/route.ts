import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { log } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validation/common";

/**
 * Landing point for Supabase email links (sign-up confirmation, password reset).
 * Exchanges the one-time `code` for a session cookie, then continues to `next`.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");
  // `next` may be /onboarding or /reset-password as well as the two app areas.
  const next = rawNext === "/onboarding" || rawNext === "/reset-password" ? rawNext : safeNextPath(rawNext, "/");

  if (!isSupabaseConfigured() || !code) return NextResponse.redirect(new URL("/login?notice=link", origin));

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // Typical cause: the link was opened in a different browser from the one that asked for it.
    log.info("auth.callback.exchange_failed", { code: error.code ?? "unknown" });
    return NextResponse.redirect(new URL("/login?notice=link", origin));
  }
  return NextResponse.redirect(new URL(next, origin));
}
