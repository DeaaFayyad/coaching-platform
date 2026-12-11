import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckInSent } from "@/lib/analytics/engagement";
import type { ReviewVideo } from "@/lib/analytics/video";
import type { Database } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { gaveSpecifics } from "@/lib/honest/specifics";

type Db = SupabaseClient<Database>;

/**
 * The check-ins this coach's clients sent in the last 30 days, each with a yes/no for "said something specific". Read as the
 * coach (they may read their clients' check-in answers); only the yes/no leaves this function.
 */
export async function loadCheckInsSent(db: Db, today: YMD): Promise<CheckInSent[]> {
  const from = `${addDays(today, -31)}T00:00:00Z`;
  const { data: sent, error } = await db.from("check_ins").select("id, client_id, submitted_at").eq("state", "submitted").not("submitted_at", "is", null).gte("submitted_at", from).limit(2000);
  if (error) throw error;
  if (sent.length === 0) return [];
  const { data: answers, error: answerError } = await db.from("check_in_answers").select("check_in_id, value_text").in("check_in_id", sent.map((c) => c.id)).eq("question_type", "text").limit(10000);
  if (answerError) throw answerError;
  const texts = new Map<string, { value_text: string | null }[]>();
  for (const a of answers) texts.set(a.check_in_id, [...(texts.get(a.check_in_id) ?? []), { value_text: a.value_text }]);
  return sent.map((c) => ({ clientId: c.client_id, sentAt: c.submitted_at as string, specifics: gaveSpecifics(texts.get(c.id) ?? []) }));
}

/** Published review videos from the last 90 days, with whether the client opened each one and replied. Read as the coach. */
export async function loadReviewVideos(db: Db, today: YMD): Promise<ReviewVideo[]> {
  const from = `${addDays(today, -90)}T00:00:00Z`;
  const [reviews, replies] = await Promise.all([
    db.from("video_messages").select("id, published_at, duration_s, clients(profile_id), video_views(viewer_id, first_viewed_at, watched_seconds)").in("kind", ["coach_review", "live_call"]).eq("status", "published").gte("published_at", from).limit(2000),
    db.from("video_messages").select("parent_id").eq("kind", "client_reply").eq("status", "published").gte("created_at", from).limit(4000),
  ]);
  if (reviews.error) throw reviews.error;
  if (replies.error) throw replies.error;
  const answered = new Set(replies.data.map((r) => r.parent_id));
  return reviews.data.map((v) => {
    const view = v.video_views.find((x) => x.viewer_id === v.clients?.profile_id);
    return { id: v.id, publishedAt: v.published_at as string, durationS: Number(v.duration_s ?? 0), view: view ? { firstViewedAt: view.first_viewed_at, watchedS: Number(view.watched_seconds) } : null, replied: answered.has(v.id) };
  });
}
