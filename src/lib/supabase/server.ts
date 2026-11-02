import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/db/types";
import { getPublicEnv } from "@/lib/env";
import { instrumentedFetch, perfLogEnabled } from "./perf";

/**
 * Supabase client acting as the signed-in user (anon key + their JWT from cookies), so Row Level
 * Security applies to every query. This is the default client for all app data access.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const env = getPublicEnv();
  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    // PERF_LOG=1 logs each request's endpoint, status and duration (no data), to find slow or repeated calls.
    ...(perfLogEnabled() ? { global: { fetch: instrumentedFetch() } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, which cannot set cookies. proxy.ts refreshes the session.
        }
      },
    },
  });
}
