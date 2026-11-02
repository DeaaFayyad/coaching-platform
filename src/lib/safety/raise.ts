import "server-only";
import { log } from "@/lib/logger";
import { createNotification, emailCoachAttention } from "@/lib/notifications/service";
import { notify } from "@/lib/notifications/content";
import { createAdminClient } from "@/lib/supabase/admin";
import { mergeHits, screenText, toDbCategory, type SafetyHit } from "./screen";

/** These warrant an email straight away; injuries are in-app and in the daily summary. */
const URGENT = new Set(["self_harm", "disordered_eating", "other"]);

export interface FlagArgs {
  coachId: string;
  clientId: string;
  clientName: string;
  sourceType: "check_in" | "message";
  sourceId: string;
  /** Everything the client wrote in this submission. */
  texts: (string | null | undefined)[];
}

/**
 * Runs the deterministic safety screen over what a client just wrote and raises a flag for each category found
 * (DECISIONS.md D-077). Idempotent: the same source and category never flags twice, so the daily sweep and the
 * submit path can both call it. Never throws: a failure to flag must not lose the client's message.
 */
export async function screenAndFlag(args: FlagArgs): Promise<SafetyHit[]> {
  const hits = mergeHits(args.texts.map((t) => screenText(t ?? "")));
  if (hits.length === 0) return [];
  try {
    const admin = createAdminClient();
    const { data: created, error } = await admin
      .from("attention_flags")
      .upsert(
        hits.map((h) => ({
          coach_id: args.coachId,
          client_id: args.clientId,
          source_type: args.sourceType,
          source_id: args.sourceId,
          category: toDbCategory(h.category),
          detected_by: "rules" as const,
          matched: h.matched,
        })),
        { onConflict: "source_type,source_id,category", ignoreDuplicates: true },
      )
      .select("category");
    if (error) throw error;
    if (created && created.length > 0) {
      log.info("safety.flag_raised", { categories: created.map((c) => c.category).join(",") });
      await createNotification(args.coachId, notify.attentionFlag(args.clientName, args.clientId), { client_id: args.clientId });
      if (created.some((c) => URGENT.has(c.category))) await emailCoachAttention(args.coachId, args.clientName, args.clientId);
    }
  } catch (e) {
    log.error("safety.flag_failed", { code: (e as { code?: string })?.code ?? "unknown" });
  }
  return hits;
}
