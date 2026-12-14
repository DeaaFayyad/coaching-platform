/**
 * Removes what the Playwright suites leave behind in the project they ran against:
 *  - every coach request whose title starts "[e2e]" (and the answers and files sent to it), and
 *  - every video whose title starts "[e2e]", with the replies to it, their notifications and their cost and AI records (the
 *    suite runs on the pretend video provider, so there is no hosted copy to remove), and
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

  const { data: videos, error: videoError } = await db.from("video_messages").select("id").like("title", "[e2e]%");
  // A project without the video migrations has no table to tidy.
  if (videoError && videoError.code !== "PGRST205" && videoError.code !== "42P01") throw videoError;
  const videoIds = (videos ?? []).map((v) => v.id);
  console.log(`${videoIds.length} test video(s) and the replies to them${dry ? " (dry run)" : ""}`);
  if (videoIds.length > 0) {
    const { data: replies, error: replyError } = await db.from("video_messages").select("id").in("parent_id", videoIds);
    if (replyError) throw replyError;
    const all = [...new Set([...videoIds, ...(replies ?? []).map((v) => v.id)])];
    const { data: assets, error: assetError } = await db.from("video_assets").select("asset_id").eq("provider", "mock").in("video_id", all);
    if (assetError) throw assetError;
    const pretend = (assets ?? []).map((a) => a.asset_id).filter((a): a is string => !!a);
    const { count, error: countError } = await db.from("notifications").select("id", { count: "exact", head: true }).in("data->>video_id", all);
    if (countError) throw countError;
    console.log(`  ${all.length - videoIds.length} more that are replies, ${count ?? 0} notification(s) about them`);
    if (!dry) {
      const steps = [
        () => db.from("notifications").delete().in("data->>video_id", all),
        () => db.from("video_cost_log").delete().in("video_id", all),
        () => db.from("ai_insights").delete().in("subject_key", all.map((id) => `video:${id}`)),
        () => db.from("video_messages").delete().in("id", all),
        // Deleting the rows queued the pretend copies; they are only files in a test folder, so the queue entry goes too.
        () => db.from("video_deletions").delete().eq("provider", "mock").in("asset_id", pretend),
      ];
      for (const step of steps) {
        const { error: stepError } = await step();
        if (stepError) throw stepError;
      }
    }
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
