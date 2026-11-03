import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MEDIA_LIMITS } from "@/lib/config";
import type { Database } from "@/lib/db/types";
import { SESSION_MEDIA_BUCKET } from "@/lib/media/rules";

type Db = SupabaseClient<Database>;

export interface MediaCommentView {
  id: string;
  authorRole: "coach" | "client";
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface SessionMediaView {
  id: string;
  kind: "photo" | "video";
  exerciseId: string | null;
  setNumber: number | null;
  caption: string;
  durationSeconds: number | null;
  mime: string;
  createdAt: string;
  /** Signed, short-lived addresses. Null when the file isn't there (yet). */
  thumbUrl: string | null;
  url: string | null;
  comments: MediaCommentView[];
}

/**
 * The finished photos and videos of one workout, with signed links and their comments. Everything is read as the caller, so a
 * client gets their own and a coach their own client's; a stranger gets nothing, because neither the rows nor the files
 * are readable to them (storage row-level security does the signing check).
 */
export async function listSessionMedia(db: Db, sessionId: string, myProfileId: string): Promise<SessionMediaView[]> {
  const { data: rows, error } = await db.from("session_media").select("id, kind, exercise_id, set_number, caption, duration_seconds, mime_type, storage_path, thumb_path, created_at").eq("session_id", sessionId).eq("status", "uploaded").order("created_at").limit(60);
  if (error) throw error;
  if (rows.length === 0) return [];

  const paths = [...new Set(rows.flatMap((r) => [r.storage_path, r.thumb_path].filter((p): p is string => !!p)))];
  const [signed, comments] = await Promise.all([
    db.storage.from(SESSION_MEDIA_BUCKET).createSignedUrls(paths, MEDIA_LIMITS.signedUrlSeconds),
    db.from("session_media_comments").select("id, media_id, author_id, author_role, body, created_at").in("media_id", rows.map((r) => r.id)).order("created_at").limit(500),
  ]);
  if (comments.error) throw comments.error;
  const urlOf = new Map<string, string>();
  for (const s of signed.data ?? []) if (s.path && s.signedUrl) urlOf.set(s.path, s.signedUrl);

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind === "video" ? "video" : "photo",
    exerciseId: r.exercise_id,
    setNumber: r.set_number,
    caption: r.caption,
    durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
    mime: r.mime_type,
    createdAt: r.created_at,
    thumbUrl: (r.thumb_path ? urlOf.get(r.thumb_path) : undefined) ?? (r.kind === "photo" ? urlOf.get(r.storage_path) : undefined) ?? null,
    url: urlOf.get(r.storage_path) ?? null,
    comments: comments.data.filter((c) => c.media_id === r.id).map((c) => ({ id: c.id, authorRole: c.author_role === "coach" ? "coach" : "client", body: c.body, createdAt: c.created_at, mine: c.author_id === myProfileId })),
  }));
}
