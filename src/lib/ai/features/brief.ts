import "server-only";
import { getCheckInDetail } from "@/lib/data/checkins";
import { buildCheckInInput } from "../context/checkin";
import { buildUserMessage } from "../prompt-format";
import { checkInBrief } from "../prompts/checkin-brief";
import { aiAvailability, createRuntime, getAiSettings, type CoachAiSettings } from "../runtime";
import { briefSchema, type Brief } from "../schemas";
import { newNonce } from "../untrusted";
import { openFlagCategories, unavailable, type Db, type FeatureUnavailable } from "./shared";

export type BriefOutcome = { status: "ok"; brief: Brief; insightId: string | null; cached: boolean; model: string; promptVersion: string } | FeatureUnavailable;

/**
 * (a) + (f): a short brief of one submitted check-in, with themes and sentiment from the fixed taxonomy. The
 * deterministic data (answers, trends, flags) is always shown beside it, so the brief is a convenience, never the
 * only way to see what the client sent.
 */
export async function generateBrief(db: Db, coachId: string, checkInId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<BriefOutcome> {
  const detail = await getCheckInDetail(db, checkInId, { withPhotos: false });
  if (!detail || detail.state !== "submitted") return unavailable("not_found", "Only a submitted check-in has a brief.");

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, detail.clientId, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const [{ data: client }, flags] = await Promise.all([db.from("clients").select("goal_type").eq("id", detail.clientId).maybeSingle(), openFlagCategories(db, detail.clientId)]);
  const input = buildCheckInInput(detail, client?.goal_type ?? null, flags);
  const user = buildUserMessage("Brief the coach on this check-in.", input.facts, input.untrusted, newNonce());

  const out = await rt.runner.structured<Brief>({
    feature: "checkin_brief",
    kind: "checkin_brief",
    clientId: detail.clientId,
    subjectKey: `check_in:${checkInId}`,
    model: rt.config.models.main,
    promptVersion: checkInBrief.version,
    system: checkInBrief.system,
    user,
    schema: briefSchema,
    effort: "low",
    maxTokens: 3000,
    cacheInput: input.cacheInput,
    numbersSource: input.numbersSource,
    extraChecks: (b) => (b.wins.length + b.struggles.length > 5 ? ["too_many_bullets"] : []),
    // When the deterministic screen has an open flag a person must look, so no suggestion is offered at all.
    transform: (b) => (input.facts.safetyFlags.length > 0 ? { ...b, talking_point: null } : b),
    sourceRefs: [{ kind: "check_in", id: checkInId }],
    fresh: opts.fresh,
  });
  if (out.status === "unavailable") return out;
  return { status: "ok", brief: out.data, insightId: out.insightId, cached: out.cached, model: out.model, promptVersion: out.promptVersion };
}
