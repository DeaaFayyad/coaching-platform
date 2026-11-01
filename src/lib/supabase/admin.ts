import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { getPublicEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";

/**
 * Service-role client: BYPASSES Row Level Security. Server only.
 *
 * Allowed uses (PLAN.md section 2): invite lookup/acceptance, profile creation at signup/onboarding,
 * the daily cron job, account deletion, and the seed script. Everything else uses the user-scoped
 * client from ./server so RLS applies. Any new use must be added to that list on purpose.
 */
export function createAdminClient() {
  const env = getPublicEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, getServerEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
