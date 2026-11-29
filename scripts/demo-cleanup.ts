/**
 * Removes what trying the demo out leaves behind: every coach request to the demo's Olivia, Chloe, Mia and Noah (the seed creates
 * none), and Mia's workouts that the seed did not write (including one left in progress), with their files, notifications and the
 * PR milestones only they earned. Only the demo accounts are ever touched.
 *
 *   npm run demo:cleanup -- --dry   say what would go, delete nothing
 *   npm run demo:cleanup
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/db/types";
import { COACH, clientEmail } from "./seed/identity";
import { REQUEST_CLIENTS, WORKOUT_CLIENTS, orphanedPrKeys, testSessions } from "./lib/demo-cleanup-plan";

const dry = process.argv.includes("--dry");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (they are in .env.local).");
  process.exit(1);
}
const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};
const done = (r: { error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
};
const files = (rows: { storage_path: string | null; thumb_path: string | null }[]) => rows.flatMap((r) => [r.storage_path, r.thumb_path]).filter((p): p is string => !!p);

/** The ids of the demo accounts by email. Anything not in this list is never read for deletion. */
async function demoUsers(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) if (u.email?.endsWith(".demo@example.com")) out.set(u.email, u.id);
    if (data.users.length < 200) return out;
  }
}

async function main() {
  const users = await demoUsers();
  const coachId = users.get(COACH.email);
  if (!coachId) return console.log("There is no demo coach here, so there is nothing to clean up.");

  const clientsOf = async (slugs: readonly string[]) => {
    const profiles = slugs.map((s) => users.get(clientEmail(s))).filter((id): id is string => !!id);
    return profiles.length ? must(await db.from("clients").select("id, full_name").eq("coach_id", coachId).in("profile_id", profiles)) : [];
  };
  const asked = await clientsOf(REQUEST_CLIENTS);
  const trained = await clientsOf(WORKOUT_CLIENTS);
  const nameOf = new Map([...asked, ...trained].map((c) => [c.id, c.full_name]));

  const requests = asked.length ? must(await db.from("coach_requests").select("id, batch_id, client_id, title").eq("coach_id", coachId).in("client_id", asked.map((c) => c.id))) : [];
  const requestIds = requests.map((r) => r.id);
  const requestFiles = requestIds.length ? files(must(await db.from("request_submissions").select("storage_path, thumb_path").in("request_id", requestIds))) : [];

  const sessions = trained.length ? testSessions(must(await db.from("workout_sessions").select("id, client_id, title, performed_on, started_at, completed_at").in("client_id", trained.map((c) => c.id)).limit(1000))) : [];
  const sessionIds = sessions.map((s) => s.id);
  const sessionFiles = sessionIds.length ? files(must(await db.from("session_media").select("storage_path, thumb_path").in("session_id", sessionIds))) : [];
  const records = sessionIds.length ? must(await db.from("personal_records").select("client_id, exercise_id, achieved_on").in("session_id", sessionIds)) : [];

  console.log(`${dry ? "Would remove" : "Removing"}: ${requests.length} request(s) with ${requestFiles.length} file(s); ${sessions.length} workout(s) with ${sessionFiles.length} file(s).`);
  for (const r of requests) console.log(`  request  ${nameOf.get(r.client_id)}: ${r.title}`);
  for (const s of sessions) console.log(`  workout  ${nameOf.get(s.client_id)}: ${s.title || "Workout"}, ${s.performed_on}${s.completed_at ? "" : " (in progress)"}`);
  if (dry) return console.log("Dry run: nothing was deleted.");

  if (requestFiles.length) done(await db.storage.from("request-media").remove(requestFiles));
  if (sessionFiles.length) done(await db.storage.from("session-media").remove(sessionFiles));

  if (requestIds.length) {
    const recipients = [...users.values()];
    done(await db.from("notifications").delete().in("recipient_id", recipients).in("data->>request_id", requestIds));
    const batches = [...new Set(requests.flatMap((r) => [r.batch_id, r.id]).filter((b): b is string => !!b))];
    done(await db.from("notifications").delete().in("recipient_id", recipients).in("data->>request_batch", batches));
    done(await db.from("coach_requests").delete().eq("coach_id", coachId).in("id", requestIds));
  }

  if (sessionIds.length) {
    done(await db.from("workout_sessions").delete().in("id", sessionIds));
    for (const client of trained) {
      const mine = records.filter((r) => r.client_id === client.id);
      if (mine.length === 0) continue;
      const left = must(await db.from("personal_records").select("exercise_id, achieved_on").eq("client_id", client.id).in("exercise_id", mine.map((r) => r.exercise_id)).limit(1000));
      const keys = orphanedPrKeys(mine, left);
      if (keys.length) done(await db.from("milestones").delete().eq("client_id", client.id).in("key", keys));
    }
  }
  console.log("Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
