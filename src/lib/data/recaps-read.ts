import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/db/types";
import { recapStatsSchema, type RecapView } from "@/lib/recaps/view";

type Db = SupabaseClient<Database>;

const toView = (r: Tables<"recaps">): RecapView => {
  const stats = recapStatsSchema.safeParse(r.stats);
  return { id: r.id, clientId: r.client_id, dayNumber: r.day_number, periodStart: r.period_start, periodEnd: r.period_end, stats: stats.success ? stats.data : null, caption: r.caption, captionAi: r.caption_ai, status: r.status as RecapView["status"], releasedAt: r.released_at };
};

/** The coach's drafts waiting for a look, newest first, with each client's name. RLS scopes this to their own clients. */
export async function listDraftRecaps(db: Db, limit = 30): Promise<(RecapView & { clientName: string })[]> {
  const { data, error } = await db.from("recaps").select("*").eq("status", "draft").order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  if (data.length === 0) return [];
  const clients = await db.from("clients").select("id, full_name").in("id", [...new Set(data.map((r) => r.client_id))]);
  if (clients.error) throw clients.error;
  const name = new Map(clients.data.map((c) => [c.id, c.full_name]));
  return data.map((r) => ({ ...toView(r), clientName: name.get(r.client_id) ?? "Client" }));
}

export async function getRecap(db: Db, id: string): Promise<RecapView | null> {
  const { data, error } = await db.from("recaps").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toView(data) : null;
}

/** A client's released recaps, newest first (RLS never returns a draft to a client). */
export async function listClientRecaps(db: Db, clientId: string): Promise<RecapView[]> {
  const { data, error } = await db.from("recaps").select("*").eq("client_id", clientId).eq("status", "released").order("day_number", { ascending: false }).limit(60);
  if (error) throw error;
  return data.map(toView);
}

/** A coach's view of a client's recaps (released and draft), for the client page. */
export async function listRecapsForCoach(db: Db, clientId: string): Promise<RecapView[]> {
  const { data, error } = await db.from("recaps").select("*").eq("client_id", clientId).neq("status", "discarded").order("day_number", { ascending: false }).limit(60);
  if (error) throw error;
  return data.map(toView);
}

/** How many times each recap has been shared. A count and nothing else: what was included, and where, is the client's business. */
export async function shareCounts(db: Db, recapIds: string[]): Promise<Map<string, number>> {
  if (recapIds.length === 0) return new Map();
  const { data, error } = await db.from("recap_shares").select("recap_id").in("recap_id", recapIds).limit(5000);
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const r of data) counts.set(r.recap_id, (counts.get(r.recap_id) ?? 0) + 1);
  return counts;
}
