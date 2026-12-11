import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VideoDraft } from "@/lib/ai/features/video-summary";
import type { Database } from "@/lib/db/types";

type Db = SupabaseClient<Database>;

/**
 * Keeps a drafted summary and its chapters as a draft: not approved, so the client sees none of it. A new draft replaces the
 * old one, including one already shown, which is hidden again until the coach approves. Written as the coach.
 */
export async function storeDraft(db: Db, videoId: string, draft: VideoDraft): Promise<void> {
  const { error } = await db.from("video_summaries").upsert({ video_id: videoId, suggested_title: draft.title, summary: draft.summary, action_items: draft.actionItems, ai_insight_id: draft.insightId, approved_by_coach: false }, { onConflict: "video_id" });
  if (error) throw error;
  const { error: gone } = await db.from("video_chapters").delete().eq("video_id", videoId).eq("source", "ai");
  if (gone) throw gone;
  if (draft.chapters.length === 0) return;
  const { error: added } = await db.from("video_chapters").insert(draft.chapters.map((c) => ({ video_id: videoId, ...c, source: "ai" as const, approved: false })));
  if (added) throw added;
}

/** The coach's view of the draft, approved or not, with the suggested chapters. */
export async function loadSummaryDraft(db: Db, videoId: string) {
  const [summary, chapters] = await Promise.all([
    db.from("video_summaries").select("suggested_title, summary, action_items, approved_by_coach, ai_insight_id, created_at").eq("video_id", videoId).maybeSingle(),
    db.from("video_chapters").select("id, start_s, title").eq("video_id", videoId).eq("source", "ai").order("start_s").limit(20),
  ]);
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const row = summary.data;
  return {
    draft: row ? { version: row.ai_insight_id ?? row.created_at, suggestedTitle: row.suggested_title, points: strings(row.summary), actions: strings(row.action_items), approved: row.approved_by_coach } : null,
    chapters: (chapters.data ?? []).map((c) => ({ id: c.id, startS: Number(c.start_s), title: c.title })),
  };
}
