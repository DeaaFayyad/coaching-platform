/**
 * The checks `npm run demo:reset` makes before it deletes anything. It erases every demo person, their data and every
 * upload, so it must be impossible to point at a project that holds anyone real by accident.
 */
export function resetProblem(env: Record<string, string | undefined>): string | null {
  const flag = env.DEMO_MODE?.trim().toLowerCase();
  if (flag !== "1" && flag !== "true") return "DEMO_MODE=1 is not set. This script only runs for the public demo.";
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see docs/deploy-demo.md).";
  let host: string;
  try {
    host = new URL(env.NEXT_PUBLIC_SUPABASE_URL).host;
  } catch {
    return "NEXT_PUBLIC_SUPABASE_URL is not an address.";
  }
  // Named twice on purpose: the address the app uses, and the one you say is safe to wipe.
  if (env.DEMO_PROJECT_HOST?.trim() !== host) return "DEMO_PROJECT_HOST must equal the host in NEXT_PUBLIC_SUPABASE_URL. Set it only to the demo project's host.";
  return null;
}

/** Sign-in addresses that are not made up. Any at all means this is not a demo project. */
export const realAccounts = (emails: (string | null | undefined)[]): number => emails.filter((e) => !e?.toLowerCase().endsWith("@example.com")).length;
