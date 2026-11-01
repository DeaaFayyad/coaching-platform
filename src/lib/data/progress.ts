import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums } from "@/lib/db/types";
import { METRIC_KEYS, summariseMetrics, type MetricRow, type MetricSummary } from "@/lib/progress/measurements";
import { PHOTO_BUCKET } from "./progress-constants";
import { movingAverage, weightTrend, type SmoothedPoint, type WeightTrend } from "@/lib/progress/moving-average";

type Db = SupabaseClient<Database>;

const SIGNED_URL_SECONDS = 300;

export interface PhotoView {
  id: string;
  takenOn: string;
  pose: Enums<"photo_pose">;
  path: string;
  /** Short-lived signed URL (private bucket); null if it couldn't be created. */
  url: string | null;
}

export interface ProgressData {
  rows: (MetricRow & { id: string; notes: string })[];
  series: SmoothedPoint[];
  trend: WeightTrend;
  summaries: MetricSummary[];
  photos: PhotoView[];
}

export async function getProgress(supabase: Db, clientId: string): Promise<ProgressData> {
  const [metrics, photoRows] = await Promise.all([
    supabase.from("body_metrics").select("*").eq("client_id", clientId).order("measured_on", { ascending: false }).limit(800),
    supabase.from("progress_photos").select("id, taken_on, pose, storage_path").eq("client_id", clientId).order("taken_on", { ascending: false }).limit(120),
  ]);
  if (metrics.error) throw metrics.error;
  if (photoRows.error) throw photoRows.error;

  const rows = metrics.data.map((m) => ({
    id: m.id,
    measured_on: m.measured_on,
    notes: m.notes,
    ...Object.fromEntries(METRIC_KEYS.map((k) => [k, m[k] === null ? null : Number(m[k])])),
  })) as (MetricRow & { id: string; notes: string })[];

  const weights = rows.filter((r) => r.weight_kg !== null && r.weight_kg !== undefined).map((r) => ({ date: r.measured_on, weightKg: Number(r.weight_kg) }));

  // The bucket is private: every image is served through a short-lived signed URL, created with the caller's
  // own session so storage RLS decides whether they may see it.
  const paths = photoRows.data.map((p) => p.storage_path);
  const urls = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  return {
    rows,
    series: movingAverage(weights),
    trend: weightTrend(weights),
    summaries: summariseMetrics(rows),
    photos: photoRows.data.map((p) => ({ id: p.id, takenOn: p.taken_on, pose: p.pose, path: p.storage_path, url: urls.get(p.storage_path) ?? null })),
  };
}
