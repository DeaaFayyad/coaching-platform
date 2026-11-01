import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Session refresh + a cheap "are you signed in?" gate for the two app areas.
 * Role checks (coach vs client) happen in the layouts via lib/auth/session, and RLS is the real boundary.
 */
export async function proxy(request: NextRequest) {
  const { response, userId, configured } = await updateSession(request);
  const { pathname } = request.nextUrl;
  const inApp = pathname === "/coach" || pathname.startsWith("/coach/") || pathname === "/client" || pathname.startsWith("/client/");

  if (configured && inApp && !userId) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(login);
    // Keep any refreshed/cleared auth cookies.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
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
