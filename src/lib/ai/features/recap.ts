import "server-only";
import { getRecap } from "@/lib/data/recaps-read";
import { firstName } from "../names";
import { buildUserMessage, type UntrustedItem } from "../prompt-format";
import { recapCaption } from "../prompts/recap-caption";
import { aiAvailability, createRuntime, getAiSettings, type CoachAiSettings } from "../runtime";
import type { StructuredRequest } from "../runner-core";
import { recapCaptionSchema, type RecapCaption } from "../schemas";
import { toneViolations } from "../tone";
import { newNonce } from "../untrusted";
import { loadStyleExamples } from "./draft";
import { openFlagCategories, unavailable, type Db, type FeatureUnavailable } from "./shared";

export type RecapCaptionOutcome = { status: "ok"; caption: string; insightId: string | null; model: string } | FeatureUnavailable;

/** What the model is told: the recap's own numbers (computed by code) and first names. Never weight, photos or any client-written text. */
export function recapFacts(p: { clientName: string; coachName: string; stats: { dayNumber: number; sessions: number; kgLifted: number; lift: { name: string; deltaKg: number } | null; goodWeeks: number; prs: { name: string }[]; milestones: string[] } }) {
  return {
    firstName: firstName(p.clientName),
    coachFirstName: firstName(p.coachName),
    dayNumber: p.stats.dayNumber,
    sessions: p.stats.sessions,
    kgLifted: p.stats.kgLifted,
    strength: p.stats.lift ? { lift: p.stats.lift.name, upByKg: p.stats.lift.deltaKg } : null,
    goodWeeks: p.stats.goodWeeks,
    personalBests: p.stats.prs.map((r) => r.name),
    milestones: p.stats.milestones,
  };
}

/** The request, as data (so tests can run it against any model). */
export function recapCaptionRequest(p: { facts: ReturnType<typeof recapFacts>; untrusted: UntrustedItem[]; model: string; clientId: string; recapId: string; fresh?: boolean; nonce?: string }): StructuredRequest<RecapCaption> {
  return {
    feature: "recap_caption",
    kind: "recap_caption",
    clientId: p.clientId,
    subjectKey: `recap:${p.recapId}`,
    model: p.model,
    promptVersion: recapCaption.version,
    system: recapCaption.system,
    user: buildUserMessage("Write the caption for this recap.", p.facts, p.untrusted, p.nonce ?? newNonce()),
    schema: recapCaptionSchema,
    effort: "low",
    maxTokens: 2000,
    cacheInput: { facts: p.facts, texts: p.untrusted.map((u) => u.text) },
    numbersSource: `${JSON.stringify(p.facts)}\n${p.untrusted.map((u) => u.text).join("\n")}`,
    extraChecks: (d) => [...toneViolations(d.caption), ...(/\b(?:weight|weigh\w*|photos?|kg lost|slim|skinny|fat)\b/i.test(d.caption) ? ["mentions_body"] : [])],
    sourceRefs: [{ kind: "client", id: p.clientId }],
    fresh: p.fresh,
  };
}

/** An AI-worded caption for a draft recap, to edit. Labelled as AI wherever it is shown; the numbers stay the code's. */
export async function draftRecapCaption(db: Db, coachId: string, coachName: string, recapId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<RecapCaptionOutcome> {
  const recap = await getRecap(db, recapId);
  if (!recap || !recap.stats || recap.status !== "draft") return unavailable("not_found", "Only a draft recap can have a caption written.");
  const flags = await openFlagCategories(db, recap.clientId);
  if (flags.length > 0) return unavailable("needs_human", "This one needs your own words.");

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, recap.clientId, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const [{ data: client }, style] = await Promise.all([db.from("clients").select("full_name").eq("id", recap.clientId).maybeSingle(), loadStyleExamples(db)]);
  const facts = recapFacts({ clientName: client?.full_name ?? "", coachName, stats: recap.stats });
  const untrusted: UntrustedItem[] = style.examples.map((text, i) => ({ label: `coach_example_${i + 1}`, text }));
  const out = await rt.runner.structured(recapCaptionRequest({ facts, untrusted, model: rt.config.models.main, clientId: recap.clientId, recapId, fresh: opts.fresh }));
  if (out.status === "unavailable") return out;
  return { status: "ok", caption: out.data.caption, insightId: out.insightId, model: out.model };
}
