import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CheckInSent } from "@/lib/analytics/engagement";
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
