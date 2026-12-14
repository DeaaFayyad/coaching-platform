/**
 * One published "weekly review" for Mia, played by the stand-in video provider: a drawn clip (sample-review.mp4, made by
 * make-sample-video.swift), captions, chapters and an approved summary. Used by the demo reset and by the screenshots.
 */
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";
import { DEMO_ACCOUNTS } from "../../src/lib/demo/constants";
import type { MockStore } from "../../src/lib/video/mock-store";
import { buildVtt, cuesToText, type Cue } from "../../src/lib/video/vtt";

export const SAMPLE_TITLE = "Your week: training and squat progress";
const SECONDS = 40;

const WORDS = [
  "Hi Mia, here is your review for the week.",
  "You did all three sessions, which is the main thing.",
  "Lower body on Monday looked steady.",
  "Upper body and the full body day are done too.",
  "Your squat has moved up over four weeks.",
  "Fifty, fifty two and a half, fifty five,",
  "and fifty seven and a half kilograms.",
  "For next week, keep the same three sessions.",
  "Add two and a half kilos if the squat moves well,",
  "and aim for a consistent bedtime.",
];
const CUES: Cue[] = WORDS.map((text, i) => ({ start: i * 4, end: i * 4 + 3.8, text }));

type Admin = SupabaseClient<Database>;

const must = <T>(what: string, result: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (result.error || result.data === null || result.data === undefined) throw new Error(`${what}: ${result.error?.message ?? "nothing came back"}`);
  return result.data as NonNullable<T>;
};

/** Removes the sample review (and its file) if it is there. */
export async function removeSampleVideo(admin: Admin, store: MockStore): Promise<void> {
  const videos = must("finding the sample", await admin.from("video_messages").select("id, video_assets(asset_id)").eq("title", SAMPLE_TITLE));
  for (const video of videos) {
    const asset = Array.isArray(video.video_assets) ? video.video_assets[0] : video.video_assets;
    if (asset?.asset_id) await store.remove(`assets/${asset.asset_id}.json`, `assets/${asset.asset_id}.bin`);
    const { error } = await admin.from("video_messages").delete().eq("id", video.id);
    if (error) throw new Error(`removing the sample: ${error.message}`);
    // Deleting it queued the file for the daily job; it is already gone.
    if (asset?.asset_id) await admin.from("video_deletions").delete().eq("asset_id", asset.asset_id);
  }
}

export async function seedSampleVideo(admin: Admin, store: MockStore): Promise<string> {
  const coach = must("finding the demo coach", await admin.from("profiles").select("id").eq("email", DEMO_ACCOUNTS.coach).maybeSingle());
  const client = must("finding the demo client", await admin.from("clients").select("id").eq("email", DEMO_ACCOUNTS.client).maybeSingle());
  await removeSampleVideo(admin, store);

  const clip = await readFile(fileURLToPath(new URL("./sample-review.mp4", import.meta.url)));
  const assetId = `as_${randomBytes(16).toString("hex")}`;
  const made = Date.now() - 3 * 3600 * 1000;
  await store.write(`assets/${assetId}.bin`, clip, "video/mp4");
  await store.write(`assets/${assetId}.json`, JSON.stringify({ media: "video", mimeType: "video/mp4", durationS: SECONDS, createdAt: made, clip: null }), "application/json");

  const when = new Date(made).toISOString();
  const video = must(
    "adding the sample",
    await admin
      .from("video_messages")
      .insert({
        coach_id: coach.id,
        client_id: client.id,
        kind: "coach_review",
        media: "video",
        title: SAMPLE_TITLE,
        note: "A sample review. Watch it, jump between the chapters, or leave a comment on a moment.",
        status: "published",
        duration_s: SECONDS,
        bytes: clip.byteLength,
        mime_type: "video/mp4",
        created_by: coach.id,
        created_at: when,
        published_at: when,
      })
      .select("id")
      .single(),
  );
  const rows = await Promise.all([
    admin.from("video_assets").insert({ video_id: video.id, provider: "mock", asset_id: assetId, playback_id: `play_${assetId}`, text_track_id: "captions" }),
    admin.from("video_transcripts").insert({ video_id: video.id, status: "ready", source: "provider", language: "en", vtt: buildVtt(CUES), text: cuesToText(CUES) }),
    admin.from("video_chapters").insert([
      { video_id: video.id, start_s: 0, title: "Training this week", approved: true },
      { video_id: video.id, start_s: 12, title: "Squat progress", approved: true },
      { video_id: video.id, start_s: 26, title: "Next week", approved: true },
    ]),
    admin.from("video_summaries").insert({
      video_id: video.id,
      summary: ["All three sessions done this week.", "Squat up from 50 kg to 57.5 kg over four weeks."],
      action_items: ["Keep the same three sessions.", "Add 2.5 kg to the squat if it moves well.", "Aim for a consistent bedtime."],
      approved_by_coach: true,
    }),
  ]);
  const failed = rows.find((r) => r.error);
  if (failed?.error) throw new Error(`adding the sample's parts: ${failed.error.message}`);
  return video.id;
}
