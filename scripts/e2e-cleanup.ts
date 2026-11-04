/**
 * Removes what the Playwright suites leave behind in the project they ran against:
 *  - every coach request whose title starts "[e2e]" (and the answers and files sent to it), and
 *  - files in the session-media bucket whose workout no longer exists (a workout the suite started and discarded).
 * Nothing else is touched. Run with:  npm run e2e:cleanup   (add --dry to list without deleting)
 */
import { createClient } from "@supabase/supabase-js";


const dry = process.argv.includes("--dry");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (they are in .env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  const { data: requests, error } = await db.from("coach_requests").select("id, title").like("title", "[e2e]%");
  if (error) throw error;
  const ids = (requests ?? []).map((r) => r.id);
  let files: string[] = [];
  if (ids.length > 0) {
    const { data: subs, error: subError } = await db.from("request_submissions").select("storage_path, thumb_path").in("request_id", ids);
    if (subError) throw subError;
    files = (subs ?? []).flatMap((s) => [s.storage_path, s.thumb_path]).filter((p): p is string => !!p);
  }
  console.log(`${ids.length} test request(s), ${files.length} file(s) sent to them${dry ? " (dry run)" : ""}`);
  if (!dry && files.length > 0) {
    const { error: rmError } = await db.storage.from("request-media").remove(files);
    if (rmError) throw rmError;
  }
  if (!dry && ids.length > 0) {
    const { error: delError } = await db.from("coach_requests").delete().in("id", ids);
    if (delError) throw delError;
  }

  // Orphans in session-media: <client>/<session>/<file>. Keep a file when its workout still exists.
  const orphans: string[] = [];
  const { data: clients } = await db.storage.from("session-media").list("", { limit: 1000 });
  for (const c of clients ?? []) {
    const { data: sessions } = await db.storage.from("session-media").list(c.name, { limit: 1000 });
    for (const s of sessions ?? []) {
      const { data: there } = await db.from("workout_sessions").select("id").eq("id", s.name).maybeSingle();
      if (there) continue;
      const { data: objects } = await db.storage.from("session-media").list(`${c.name}/${s.name}`, { limit: 1000 });
      for (const o of objects ?? []) orphans.push(`${c.name}/${s.name}/${o.name}`);
    }
  }
  console.log(`${orphans.length} file(s) from workouts that no longer exist${dry ? " (dry run)" : ""}`);
  if (!dry && orphans.length > 0) {
    const { error: orphanError } = await db.storage.from("session-media").remove(orphans);
    if (orphanError) throw orphanError;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
