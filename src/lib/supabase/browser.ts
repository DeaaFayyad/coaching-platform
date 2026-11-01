import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/db/types";
import { getPublicEnv } from "@/lib/env";

/** Browser client (anon key). Used for Realtime subscriptions and direct-to-Storage uploads. */
export function createClient() {
  const env = getPublicEnv();
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
