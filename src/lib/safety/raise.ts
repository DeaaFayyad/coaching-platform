import "server-only";
import { log } from "@/lib/logger";
import { createNotification, emailCoachAttention } from "@/lib/notifications/service";
import { notify, type NotificationContent } from "@/lib/notifications/content";
import { createAdminClient } from "@/lib/supabase/admin";
import { mergeHits, screenText, toDbCategory, type SafetyCategory, type SafetyHit } from "./screen";

/** These warrant an email straight away; injuries are in-app and in the daily summary. */
const URGENT = new Set<SafetyCategory>(["self_harm", "disordered_eating", "other"]);

export interface FlagTarget {
  coachId: string;
  clientId: string;
  clientName: string;
  sourceType: "check_in" | "message" | "journal" | "quick_log";
  sourceId: string;
}

export interface FlagArgs extends FlagTarget {
  /** Everything the client wrote in this submission. */
  texts: (string | null | undefined)[];
  /**
   * For sealed writing (journal, quick log): flag only what is urgent. An injury or a niggle waits for the coach to read
   * it at release; keeping that back is what makes sealed notes worth writing honestly (D-126).
   */
  urgentOnly?: boolean;
}

/** Writes the flags, tells the coach once per new flag, and emails straight away when any is urgent. Never throws. */
async function raise(target: FlagTarget, hits: SafetyHit[], via: "text" | "request", content: NotificationContent = notify.attentionFlag(target.clientName, target.clientId)): Promise<void> {
  if (hits.length === 0) return;
  try {
    const admin = createAdminClient();
    const { data: created, error } = await admin
      .from("attention_flags")
      .upsert(
        hits.map((h) => ({
          coach_id: target.coachId,
          client_id: target.clientId,
          source_type: target.sourceType,
          source_id: target.sourceId,
          category: toDbCategory(h.category),
          detected_by: "rules" as const,
          via,
          matched: h.matched,
        })),
        { onConflict: "source_type,source_id,category", ignoreDuplicates: true },
      )
      .select("category");
    if (error) throw error;
    if (created && created.length > 0) {
      log.info("safety.flag_raised", { categories: created.map((c) => c.category).join(",") });
      await createNotification(target.coachId, content, { client_id: target.clientId });
      if (created.some((c) => URGENT.has(c.category as SafetyCategory))) await emailCoachAttention(target.coachId, target.clientName, target.clientId);
    }
  } catch (e) {
    log.error("safety.flag_failed", { code: (e as { code?: string })?.code ?? "unknown" });
  }
}

/**
 * Runs the deterministic safety screen over what a client just wrote and raises a flag for each category found
 * (DECISIONS.md D-077). Idempotent: the same source and category never flags twice, so the daily sweep and the
 * submit path can both call it. Never throws: a failure to flag must not lose the client's message. Returns every hit
 * (so the caller can show the client support), including any it chose not to raise (see `urgentOnly`).
 */
export async function screenAndFlag(args: FlagArgs): Promise<SafetyHit[]> {
  const all = mergeHits(args.texts.map((t) => screenText(t ?? "")));
  await raise(args, args.urgentOnly ? all.filter((h) => URGENT.has(h.category)) : all, "text");
  return all;
}

/**
 * A flag the client themselves asked for ("I need help now", or "Let [coach] know" after a private note): there is no text
 * to screen, and what they wrote stays where it was. The category is always the generic one, because the client agreed to
 * tell their coach they could use a conversation, not what the private note was about. `content` lets "help now" say so in
 * the coach's notification.
 */
export async function flagByRequest(target: FlagTarget, content?: NotificationContent): Promise<void> {
  await raise(target, [{ category: "other", matched: "asked for help" }], "request", content);
}
