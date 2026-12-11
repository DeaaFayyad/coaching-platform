import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { PHOTO_BUCKET } from "@/lib/data/progress-constants";
import { ATTACHMENT_BUCKET } from "@/lib/data/messages-constants";
import { REQUEST_MEDIA_BUCKET, SESSION_MEDIA_BUCKET } from "@/lib/media/rules";
import { appName } from "@/lib/env";
import { toCsv } from "./csv";
import { createZip, type ZipEntry } from "./zip";

type Db = SupabaseClient<Database>;
type Row = Record<string, unknown>;

/** Total size of images included. Beyond it, files are listed but left out (the archive is built in memory). */
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
/** How many files are read from storage at once. */
const DOWNLOADS_AT_ONCE = 6;
const LIMIT = 20000;

/** Tables whose rows carry the client's own `client_id`. Read with the CLIENT'S session, so RLS decides what is theirs. */
const BY_CLIENT = [
  "body_metrics", "progress_photos", "habits", "habit_logs", "daily_logs", "food_log_entries", "favourite_foods", "saved_meals",
  "nutrition_targets", "workout_sessions", "workout_sets", "workout_exercise_notes", "session_media", "coach_requests", "request_submissions", "request_events", "request_submission_notes", "session_reactions", "session_comments", "readiness_checks", "personal_records", "check_ins", "check_in_answers", "threads", "messages", "weekly_digests",
  // The progress hub and honest check-ins: everything the client wrote, including notes marked "Just for me" (theirs to take with them).
  "quick_logs", "journal_entries", "hub_preferences", "milestones", "hub_notes", "recaps", "recap_shares",
  // Video reviews they've been sent, and their own replies. Row-level security leaves out drafts and anything not yet published.
  "video_messages",
] as const;

/** A link to download one video, good for a short while. "preparing" means the provider is still making the file. */
export type VideoLink = (videoId: string) => Promise<{ url: string; expiresAt: number } | "preparing" | null>;

export interface ExportResult {
  filename: string;
  zip: Uint8Array;
  counts: Record<string, number>;
}

/**
 * Everything a client has entered or can see about themselves, as `data.json`, one CSV per table, and their photos.
 * It reads through the client's own session, so it can only ever contain what row-level security lets them read.
 * What it deliberately leaves out is the coach's own record-keeping (private notes, risk scores, AI summaries): see
 * the README.txt inside and DECISIONS.md D-105.
 */
export async function buildClientExport(db: Db, client: { id: string; fullName: string }, profileId: string, now: Date = new Date(), videoLink?: VideoLink): Promise<ExportResult> {
  const tables: Record<string, Row[]> = {};
  const fetchRows = async (table: string, run: () => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) => {
    const { data, error } = await run();
    if (error) throw new Error(`export ${table}: ${error.message}`);
    tables[table] = data ?? [];
  };

  const [profile, clientRow] = await Promise.all([db.from("profiles").select("full_name, email, timezone, consented_at, privacy_notice_version, created_at").eq("id", profileId).maybeSingle(), db.from("clients").select("full_name, email, goal_text, goal_type, status, start_date, height_cm, created_at").eq("id", client.id).maybeSingle()]);
  if (profile.error) throw profile.error;
  if (clientRow.error) throw clientRow.error;

  // Every database call is a full round trip, so the reads that do not depend on each other go out together.
  await Promise.all([
    ...BY_CLIENT.map((t) => fetchRows(t, () => db.from(t).select("*").eq("client_id", client.id).limit(LIMIT) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>)),
    // Exercises they starred (kept by profile, not by client).
    fetchRows("exercise_favourites", () => db.from("exercise_favourites").select("*").eq("profile_id", profileId).limit(LIMIT)),
    fetchRows("programs", () => db.from("programs").select("*").eq("client_id", client.id).limit(LIMIT)),
    fetchRows("meal_plans", () => db.from("meal_plans").select("*").eq("client_id", client.id).limit(LIMIT)),
  ]);
  const programIds = tables.programs.map((p) => p.id as string);
  const planIds = tables.meal_plans.map((p) => p.id as string);
  // Comments on their workout photos and videos (their own and their coach's), by the media they belong to.
  const mediaIds = (tables.session_media ?? []).map((m) => m.id as string);
  const videos = (tables.video_messages ?? []).filter((v) => v.status !== "deleted");
  tables.video_messages = videos;
  const videoIds = videos.map((v) => v.id as string);
  await Promise.all([
    ...(videoIds.length
      ? (["video_transcripts", "video_chapters", "video_summaries", "video_comments", "video_views"] as const).map((t) => fetchRows(t, () => db.from(t).select("*").in("video_id", videoIds).limit(LIMIT) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>))
      : []),
    fetchRows("program_weeks", () => (programIds.length ? db.from("program_weeks").select("*").in("program_id", programIds).limit(LIMIT) : Promise.resolve({ data: [], error: null }))),
    fetchRows("program_days", () => (programIds.length ? db.from("program_days").select("*").in("program_id", programIds).limit(LIMIT) : Promise.resolve({ data: [], error: null }))),
    fetchRows("program_exercises", () => (programIds.length ? db.from("program_exercises").select("*").in("program_id", programIds).limit(LIMIT) : Promise.resolve({ data: [], error: null }))),
    fetchRows("meal_plan_days", () => (planIds.length ? db.from("meal_plan_days").select("*").in("plan_id", planIds).limit(LIMIT) : Promise.resolve({ data: [], error: null }))),
    fetchRows("session_media_comments", () => (mediaIds.length ? db.from("session_media_comments").select("*").in("media_id", mediaIds).limit(LIMIT) : Promise.resolve({ data: [], error: null }))),
  ]);

  // Photos and chat attachments: private files, read through the client's session under storage row-level security.
  const files: ZipEntry[] = [];
  const skipped: string[] = [];
  let imageBytes = 0;
  const sources: { bucket: string; path: string; name: string }[] = [
    ...tables.progress_photos.map((p) => ({ bucket: PHOTO_BUCKET, path: String(p.storage_path), name: `photos/${p.taken_on}-${p.pose}-${String(p.id).slice(0, 8)}.jpg` })),
    ...tables.session_media.filter((m) => m.status === "uploaded").map((m) => ({ bucket: SESSION_MEDIA_BUCKET, path: String(m.storage_path), name: `workout-media/${String(m.created_at).slice(0, 10)}-${String(m.id).slice(0, 8)}.${String(m.storage_path).split(".").pop()}` })),
    ...tables.request_submissions.filter((m) => m.status === "uploaded" && m.storage_path).map((m) => ({ bucket: REQUEST_MEDIA_BUCKET, path: String(m.storage_path), name: `request-media/${String(m.created_at).slice(0, 10)}-${String(m.id).slice(0, 8)}.${String(m.storage_path).split(".").pop()}` })),
    ...tables.messages.filter((m) => m.attachment_path).map((m) => ({ bucket: ATTACHMENT_BUCKET, path: String(m.attachment_path), name: `message-photos/${String(m.created_at).slice(0, 10)}-${String(m.id).slice(0, 8)}.jpg` })),
  ];
  // A few at a time (one round trip each), but kept in order and counted against the size limit in that order, so the file holds
  // what it always did. At most one batch is read past the limit.
  for (let i = 0; i < sources.length; i += DOWNLOADS_AT_ONCE) {
    const batch = sources.slice(i, i + DOWNLOADS_AT_ONCE);
    if (imageBytes >= MAX_IMAGE_BYTES) {
      skipped.push(...batch.map((b) => b.name));
      continue;
    }
    const got = await Promise.all(
      batch.map(async (src) => {
        const { data, error } = await db.storage.from(src.bucket).download(src.path);
        return error || !data ? null : new Uint8Array(await data.arrayBuffer());
      }),
    );
    batch.forEach((src, j) => {
      const bytes = got[j];
      if (!bytes || imageBytes + bytes.length > MAX_IMAGE_BYTES) return void skipped.push(src.name);
      imageBytes += bytes.length;
      files.push({ name: src.name, data: bytes, modified: now });
    });
  }

  const links: string[] = [];
  if (videoLink) {
    // One at a time: each is a call to the video provider.
    for (const v of videos.filter((x) => x.status === "published" || x.status === "ready")) {
      const link = await videoLink(v.id as string).catch(() => null);
      const name = `${String(v.created_at).slice(0, 10)} ${v.title || (v.kind === "client_reply" ? "Your reply" : "Review")}`;
      if (link === "preparing") links.push(`${name}\r\n  Still being prepared. Export again in a few minutes for its link.`);
      else if (link) links.push(`${name}\r\n  ${link.url}\r\n  Works until ${new Date(link.expiresAt).toISOString()}`);
    }
  }

  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const stamp = now.toISOString().slice(0, 10);
  const readme = [
    `${appName()}: your data`,
    `Exported ${now.toISOString()}`,
    "",
    "What is in this file",
    "- data.json: everything below in one file.",
    "- csv/*.csv: one spreadsheet per kind of data (open them in Excel, Numbers or Sheets).",
    "- photos/, message-photos/, workout-media/ and request-media/: your progress photos, the photos you and your coach sent each other, and the photos and videos from your workouts and your coach's requests.",
    "- Your quick logs and journal notes are in there too, including any you marked \"Just for me\". They are yours.",
    ...(videos.length ? ["- Video reviews and your replies: their details and transcripts are in data.json and csv/. video-links.txt has download links that stop working after about a day."] : []),
    "",
    "What is not in this file",
    "- Your coach's own private notes, planning and records about you, and any summaries or scores they generated. Those belong to your coach's records; ask them if you'd like a copy.",
    "",
    ...(skipped.length ? [`${skipped.length} photo(s) were left out because the file would have been too large:`, ...skipped.map((s) => `- ${s}`), "Ask your coach to send them, or export again after deleting some."] : []),
    "",
    "Dates are in YYYY-MM-DD form; times are UTC. In spreadsheets, text beginning with = + - or @ is shown with a leading apostrophe so it can't run as a formula.",
  ].join("\r\n");

  const json = JSON.stringify({ exported_at: now.toISOString(), account: profile.data, client: clientRow.data, tables }, null, 2);
  const entries: ZipEntry[] = [
    { name: "README.txt", data: readme, modified: now },
    { name: "data.json", data: json, modified: now },
    { name: "csv/profile.csv", data: toCsv(profile.data ? [profile.data] : []), modified: now },
    { name: "csv/client.csv", data: toCsv(clientRow.data ? [clientRow.data] : []), modified: now },
    ...Object.entries(tables).map(([name, rows]) => ({ name: `csv/${name}.csv`, data: toCsv(rows), modified: now })),
    ...(links.length ? [{ name: "video-links.txt", data: links.join("\r\n\r\n"), modified: now }] : []),
    ...files,
  ];
  const safeName = client.fullName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";
  return { filename: `${safeName}-data-${stamp}.zip`, zip: createZip(entries, now), counts };
}
