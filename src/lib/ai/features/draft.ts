import "server-only";
import { getCheckInDetail } from "@/lib/data/checkins";
import { buildCheckInInput } from "../context/checkin";
import { firstName } from "../names";
import { buildUserMessage, type UntrustedItem } from "../prompt-format";
import { replyDraft } from "../prompts/reply-draft";
import { aiAvailability, createRuntime, getAiSettings, type CoachAiSettings } from "../runtime";
import { replyDraftSchema } from "../schemas";
import { newNonce } from "../untrusted";
import { openFlagCategories, unavailable, type Db, type FeatureUnavailable } from "./shared";

export type DraftOutcome = { status: "ok"; draft: string; insightId: string | null; cached: boolean; examples: number } | FeatureUnavailable;

const MAX_EXAMPLES = 12;

/**
 * The coach's own past messages that no AI helped write, spread across their history: the model's style sample.
 * Messages that came from an AI draft (edited or not) are excluded, so the voice never drifts towards its own output.
 */
export async function loadStyleExamples(db: Db): Promise<{ examples: string[]; eligible: number }> {
  const { data, error } = await db.from("messages").select("body").eq("sender_role", "coach").is("draft_source", null).order("created_at", { ascending: false }).limit(80);
  if (error) throw error;
  const eligible = data.map((m) => m.body.trim()).filter((b) => b.length >= 30 && b.length <= 600);
  const step = Math.max(1, Math.floor(eligible.length / MAX_EXAMPLES));
  return { examples: eligible.filter((_, i) => i % step === 0).slice(0, MAX_EXAMPLES).map((b) => b.slice(0, 300)), eligible: eligible.length };
}

/**
 * (c): a draft reply for the coach to edit and send themselves. It declines, with no model call at all, whenever the
 * safety screen has anything open for this client: those moments need the coach's own words (D-090).
 */
export async function draftReply(db: Db, coachId: string, coachName: string, checkInId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<DraftOutcome> {
  const detail = await getCheckInDetail(db, checkInId, { withPhotos: false });
  if (!detail) return unavailable("not_found", "That check-in wasn't found.");

  const flags = await openFlagCategories(db, detail.clientId);
  if (flags.length > 0) return unavailable("needs_human", "This one needs your own words. The app doesn't draft replies when something has been flagged for your personal attention.");

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, detail.clientId, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const [{ data: client }, style] = await Promise.all([db.from("clients").select("goal_type").eq("id", detail.clientId).maybeSingle(), loadStyleExamples(db)]);
  const input = buildCheckInInput(detail, client?.goal_type ?? null, flags);
  const facts = { ...input.facts, coachFirstName: firstName(coachName) };
  // The coach's examples are wrapped like client text: they are quoted style data, never instructions.
  const untrusted: UntrustedItem[] = [...input.untrusted, ...style.examples.map((text, i) => ({ label: `coach_example_${i + 1}`, text }))];

  const out = await rt.runner.structured({
    feature: "reply_draft",
    kind: "reply_draft",
    clientId: detail.clientId,
    subjectKey: `reply:${checkInId}`,
    model: rt.config.models.main,
    promptVersion: replyDraft.version,
    system: replyDraft.system,
    user: buildUserMessage("Draft the coach's reply to this check-in.", facts, untrusted, newNonce()),
    schema: replyDraftSchema,
    effort: "medium",
    maxTokens: 3000,
    cacheInput: { facts, texts: untrusted.map((u) => u.text) },
    numbersSource: `${JSON.stringify(facts)}\n${untrusted.map((u) => u.text).join("\n")}`,
    sourceRefs: [{ kind: "check_in", id: checkInId }],
    fresh: opts.fresh,
  });
  if (out.status === "unavailable") return out;
  return { status: "ok", draft: out.data.draft, insightId: out.insightId, cached: out.cached, examples: style.examples.length };
}
