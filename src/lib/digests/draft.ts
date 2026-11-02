import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { draftDigestWords } from "@/lib/ai/features/digest";
import { openFlagCategories } from "@/lib/ai/features/shared";
import { aiAvailability, type AiRuntime } from "@/lib/ai/runtime";
import { toJson } from "@/lib/db/json";
import type { Database } from "@/lib/db/types";
import type { YMD } from "@/lib/format/au";
import { log } from "@/lib/logger";
import { loadDigestStats } from "./stats";
import { fallbackDigestText, isQuietWeek } from "./types";

type Db = SupabaseClient<Database>;

export type DraftResult = "created" | "exists" | "quiet";

/**
 * Makes (at most) one DRAFT digest for a client and week. The stats always come from code. The words come from AI only
 * when it is switched on for the coach and the client and nothing is flagged for a person; otherwise from the stats
 * alone. Either way it stays a draft until the coach approves it, and nothing here can reach the client.
 */
export async function createDigestDraft(db: Db, coachId: string, client: { id: string; fullName: string }, week: YMD, runtime: AiRuntime | null): Promise<DraftResult> {
  const { data: existing, error } = await db.from("weekly_digests").select("id").eq("client_id", client.id).eq("week_start", week).maybeSingle();
  if (error) throw error;
  if (existing) return "exists";

  const stats = await loadDigestStats(db, client.id, week);
  if (isQuietWeek(stats)) return "quiet";

  let text = fallbackDigestText(stats);
  let ai: { model: string; promptVersion: string } | null = null;
  if (runtime) {
    const [availability, flags] = await Promise.all([aiAvailability(db, coachId, client.id, runtime.settings), openFlagCategories(db, client.id)]);
    if (availability.ok && flags.length === 0) {
      const words = await draftDigestWords(runtime, client, stats);
      if (words.status === "ok") {
        text = words.text;
        ai = { model: words.model, promptVersion: words.promptVersion };
      } else {
        log.info("digest.ai_skipped", { reason: words.reason });
      }
    }
  }

  const { error: insertError } = await db.from("weekly_digests").insert({
    coach_id: coachId,
    client_id: client.id,
    week_start: week,
    status: "draft",
    ai_assisted: ai !== null,
    headline: text.headline,
    wins: toJson(text.wins),
    focus: toJson(text.focus),
    stats: toJson(stats),
    model: ai?.model ?? null,
    prompt_version: ai?.promptVersion ?? null,
  });
  if (insertError?.code === "23505") return "exists"; // another run got there first
  if (insertError) throw insertError;
  return "created";
}

/** Drafts for every active, joined client the coach has. Returns counts only. */
export async function createDigestDrafts(db: Db, coachId: string, week: YMD, runtime: AiRuntime | null): Promise<{ created: number; existing: number; quiet: number; failed: number }> {
  const { data: clients, error } = await db.from("clients").select("id, full_name").eq("status", "active").not("profile_id", "is", null).order("full_name").limit(1000);
  if (error) throw error;
  const counts = { created: 0, existing: 0, quiet: 0, failed: 0 };
  for (const c of clients) {
    try {
      const r = await createDigestDraft(db, coachId, { id: c.id, fullName: c.full_name }, week, runtime);
      if (r === "created") counts.created++;
      else if (r === "exists") counts.existing++;
      else counts.quiet++;
    } catch (e) {
      counts.failed++;
      log.error("digest.draft_failed", { code: (e as { code?: string })?.code ?? "unknown" });
    }
  }
  return counts;
}
