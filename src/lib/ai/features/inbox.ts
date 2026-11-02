import "server-only";
import type { InboxAiProps } from "@/components/ai/types";
import type { CheckInDetail } from "@/lib/data/checkins";
import { aiAvailability, getAiSettings } from "../runtime";
import { briefSchema } from "../schemas";
import { detectThemes } from "../themes";
import { openFlagCategories, type Db } from "./shared";

/**
 * What the inbox needs to know about AI for one check-in, without calling a model: is it allowed, is there already a
 * stored brief, may a reply be drafted. Page loads never spend tokens; the panel asks for a brief itself once it shows.
 */
export async function loadInboxAi(db: Db, coachId: string, detail: CheckInDetail): Promise<InboxAiProps> {
  const settings = await getAiSettings(db, coachId);
  const [availability, flags, stored] = await Promise.all([
    aiAvailability(db, coachId, detail.clientId, settings),
    openFlagCategories(db, detail.clientId),
    db.from("ai_insights").select("id, content, model, feedback").eq("kind", "checkin_brief").eq("subject_key", `check_in:${detail.id}`).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // An existing brief is only shown while AI is still allowed for this client.
  const parsed = availability.ok && stored.data ? briefSchema.safeParse(stored.data.content) : null;
  const text = detail.answers.filter((a) => a.type === "text" && a.valueText).map((a) => a.valueText as string).join("\n");

  return {
    availability: availability.ok ? { available: true } : { available: false, reason: availability.reason, message: availability.message },
    stored: parsed?.success && stored.data ? { brief: parsed.data, insightId: stored.data.id, model: stored.data.model, rating: (stored.data.feedback ?? 0) as -1 | 0 | 1 } : null,
    canDraft: !availability.ok
      ? { ok: false, message: availability.message }
      : flags.length > 0
        ? { ok: false, message: "This one needs your own words: the app doesn't draft replies when something has been flagged for your personal attention." }
        : { ok: true },
    ruleThemes: detectThemes(text),
  };
}
