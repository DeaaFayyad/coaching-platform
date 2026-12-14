import { NextResponse, type NextRequest } from "next/server";
import { demoMode } from "@/lib/env";
import { buildCsp, newNonce } from "@/lib/security/csp";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Session refresh + a cheap "are you signed in?" gate for the two app areas.
 * Role checks (coach vs client) happen in the layouts via lib/auth/session, and RLS is the real boundary.
 */
export async function proxy(request: NextRequest) {
  // A fresh nonce and Content Security Policy per request. The request copy lets Next.js put the nonce on its own
  // scripts while rendering (D-102); the response copy is what the browser enforces.
  const nonce = newNonce();
  // The same rule as lib/video/provider (which the proxy can't import): keys mean Mux unless the mock was asked for.
  const mux = !demoMode() && process.env.VIDEO_PROVIDER !== "mock" && Boolean(process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET);
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === "development", supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, mux });
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);

  const { response, userId, configured } = await updateSession(request);
  response.headers.set("Content-Security-Policy", csp);
  const { pathname } = request.nextUrl;
  const inApp = pathname === "/coach" || pathname.startsWith("/coach/") || pathname === "/client" || pathname.startsWith("/client/");

  if (configured && inApp && !userId) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(login);
    // Keep any refreshed/cleared auth cookies.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and the PWA files.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
