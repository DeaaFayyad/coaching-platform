import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { DataMomentKind } from "@/lib/video/recorder/chapters";

type Db = SupabaseClient<Database>;

/** Everything the watching screen shows, read as the person watching: row-level security decides what is in it. */
export interface WatchData {
  id: string;
  status: string;
  media: "video" | "audio";
  kind: string;
  title: string;
  note: string;
  durationS: number;
  createdAt: string;
  publishedAt: string | null;
  clientId: string;
  coachId: string;
  createdBy: string;
  checkinId: string | null;
  transcript: { status: string; language: string; vtt: string; source: string } | null;
  chapters: { id: string; startS: number; title: string; dataKind: DataMomentKind | null }[];
  comments: { id: string; tS: number; body: string; author: string; mine: boolean }[];
  summary: { points: string[]; actions: string[] } | null;
  /** The viewer's own progress. */
  progress: { positionS: number; watchedS: number };
  /** For the sender: whether the other person has watched it. */
  seenByOther: { watchedS: number; completed: boolean; lastAt: string } | null;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export async function loadWatch(db: Db, videoId: string, viewer: { id: string; names: { coach: string; client: string } }): Promise<WatchData | null> {
  const { data: video } = await db.from("video_messages").select("id, status, media, kind, title, note, duration_s, created_at, published_at, client_id, coach_id, created_by, checkin_id").eq("id", videoId).maybeSingle();
  if (!video || video.status === "deleted") return null;
  const [transcript, chapters, comments, summary, views] = await Promise.all([
    db.from("video_transcripts").select("status, language, vtt, source").eq("video_id", videoId).maybeSingle(),
    db.from("video_chapters").select("id, start_s, title, data_ref").eq("video_id", videoId).order("start_s").limit(100),
    db.from("video_comments").select("id, t_s, body, author_id, author_role").eq("video_id", videoId).order("t_s").limit(200),
    db.from("video_summaries").select("summary, action_items, approved_by_coach").eq("video_id", videoId).maybeSingle(),
    db.from("video_views").select("viewer_id, watched_seconds, completed, last_position_s, last_viewed_at").eq("video_id", videoId).limit(5),
  ]);
  const mine = (views.data ?? []).find((v) => v.viewer_id === viewer.id);
  const other = video.created_by === viewer.id ? (views.data ?? []).find((v) => v.viewer_id !== viewer.id) : undefined;
  return {
    id: video.id,
    status: video.status,
    media: video.media === "audio" ? "audio" : "video",
    kind: video.kind,
    title: video.title,
    note: video.note,
    durationS: Number(video.duration_s ?? 0),
    createdAt: video.created_at,
    publishedAt: video.published_at,
    clientId: video.client_id,
    coachId: video.coach_id,
    createdBy: video.created_by,
    checkinId: video.checkin_id,
    transcript: transcript.data ? { status: transcript.data.status, language: transcript.data.language, vtt: transcript.data.vtt, source: transcript.data.source } : null,
    chapters: (chapters.data ?? []).map((c) => ({ id: c.id, startS: Number(c.start_s), title: c.title, dataKind: ((c.data_ref as { kind?: DataMomentKind } | null)?.kind ?? null) })),
    comments: (comments.data ?? []).map((c) => ({ id: c.id, tS: Number(c.t_s), body: c.body, mine: c.author_id === viewer.id, author: c.author_id === viewer.id ? "You" : c.author_role === "coach" ? viewer.names.coach : viewer.names.client })),
    // Only what the coach has approved is shown here; a draft is edited in its own panel.
    summary: summary.data?.approved_by_coach ? { points: strings(summary.data.summary), actions: strings(summary.data.action_items) } : null,
    progress: { positionS: Number(mine?.last_position_s ?? 0), watchedS: Number(mine?.watched_seconds ?? 0) },
    seenByOther: other ? { watchedS: Number(other.watched_seconds), completed: other.completed, lastAt: other.last_viewed_at } : null,
  };
}
