import "server-only";
import { getCheckInDetail } from "@/lib/data/checkins";
import { loadWeek, type WeekData } from "@/lib/data/week";
import { buildCheckInInput } from "../context/checkin";
import { buildWeekStoryInput } from "../context/week-story";
import { firstName } from "../names";
import { buildUserMessage, type UntrustedItem } from "../prompt-format";
import { clarifyingQuestions } from "../prompts/clarifying-questions";
import { congrats } from "../prompts/congrats";
import { weekStory } from "../prompts/week-story";
import { aiAvailability, createRuntime, getAiSettings, type AiRuntime, type CoachAiSettings } from "../runtime";
import type { StructuredRequest } from "../runner-core";
import { congratsSchema, questionsSchema, weekStorySchema, type Congrats, type Questions, type WeekStory } from "../schemas";
import { toneViolations } from "../tone";
import { newNonce } from "../untrusted";
import { loadStyleExamples } from "./draft";
import { openFlagCategories, unavailable, type Db, type FeatureUnavailable } from "./shared";

export type StoryOutcome = { status: "ok"; story: string; insightId: string | null; cached: boolean; model: string } | FeatureUnavailable;
export type QuestionsOutcome = { status: "ok"; questions: string[]; insightId: string | null; cached: boolean; model: string } | FeatureUnavailable;
export type CongratsOutcome = { status: "ok"; draft: string; insightId: string | null; cached: boolean; model: string } | FeatureUnavailable;

interface Prepared {
  rt: AiRuntime;
  clientId: string;
  week: WeekData;
  input: ReturnType<typeof buildWeekStoryInput>;
}

const NEEDS_HUMAN = "This one needs your own words. The app doesn't write about a week when something has been flagged for your personal attention.";

/**
 * Everything both week features share: the check-in must be submitted, nothing may be flagged for a person, AI must be
 * allowed for this client, and the facts are computed from what THIS coach can read (so a sealed or "Just for me" entry
 * is not in them). Returns what to send the model, or the "no AI this time" answer.
 */
async function prepare(db: Db, coachId: string, coachName: string | undefined, checkInId: string, opts: { settings?: CoachAiSettings }): Promise<Prepared | FeatureUnavailable> {
  const detail = await getCheckInDetail(db, checkInId, { withPhotos: false });
  if (!detail || detail.state !== "submitted") return unavailable("not_found", "Only a submitted check-in has a week story.");
  const flags = await openFlagCategories(db, detail.clientId);
  if (flags.length > 0) return unavailable("needs_human", NEEDS_HUMAN);

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, detail.clientId, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const [{ data: client }, week] = await Promise.all([db.from("clients").select("goal_type").eq("id", detail.clientId).maybeSingle(), loadWeek(db, detail.clientId, detail.dueOn)]);
  const checkIn = buildCheckInInput(detail, client?.goal_type ?? null, flags);
  const input = buildWeekStoryInput({ clientName: detail.clientName, coachName, week, checkIn: checkIn.facts, safetyFlags: flags, checkInTexts: checkIn.untrusted });
  return { rt, clientId: detail.clientId, week, input };
}

const isUnavailable = (p: Prepared | FeatureUnavailable): p is FeatureUnavailable => "status" in p;

type WeekInput = ReturnType<typeof buildWeekStoryInput>;

/** The request for the week story, as data (so tests can run it against any model, including one that obeys what a client wrote). */
export function weekStoryRequest(p: { input: WeekInput; model: string; clientId: string; checkInId: string; fresh?: boolean; nonce?: string }): StructuredRequest<WeekStory> {
  return {
    feature: "week_story",
    kind: "week_story",
    clientId: p.clientId,
    subjectKey: `week:${p.checkInId}`,
    model: p.model,
    promptVersion: weekStory.version,
    system: weekStory.system,
    user: buildUserMessage("Write the week story for the coach.", p.input.facts, p.input.untrusted, p.nonce ?? newNonce()),
    schema: weekStorySchema,
    effort: "low",
    maxTokens: 3000,
    cacheInput: p.input.cacheInput,
    numbersSource: p.input.numbersSource,
    extraChecks: (d) => toneViolations(d.story),
    sourceRefs: [{ kind: "check_in", id: p.checkInId }],
    fresh: p.fresh,
  };
}

/** The week in a few sentences for the coach. The rules found the patterns; this only words them. */
export async function generateWeekStory(db: Db, coachId: string, coachName: string, checkInId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<StoryOutcome> {
  const p = await prepare(db, coachId, coachName, checkInId, opts);
  if (isUnavailable(p)) return p;
  const out = await p.rt.runner.structured(weekStoryRequest({ input: p.input, model: p.rt.config.models.main, clientId: p.clientId, checkInId, fresh: opts.fresh }));
  if (out.status === "unavailable") return out;
  return { status: "ok", story: out.data.story, insightId: out.insightId, cached: out.cached, model: out.model };
}

/** The request for clarifying questions, as data. */
export function questionsRequest(p: { input: WeekInput; model: string; clientId: string; checkInId: string; fresh?: boolean; nonce?: string }): StructuredRequest<Questions> {
  return {
    feature: "clarifying_questions",
    kind: "clarifying_questions",
    clientId: p.clientId,
    subjectKey: `questions:${p.checkInId}`,
    model: p.model,
    promptVersion: clarifyingQuestions.version,
    system: clarifyingQuestions.system,
    user: buildUserMessage("Suggest questions the coach could send.", p.input.facts, p.input.untrusted, p.nonce ?? newNonce()),
    schema: questionsSchema,
    effort: "low",
    maxTokens: 3000,
    cacheInput: p.input.cacheInput,
    numbersSource: p.input.numbersSource,
    extraChecks: (d) => [
      ...d.questions.flatMap((q) => [...(q.endsWith("?") ? [] : ["not_a_question"]), ...toneViolations(q)]),
      ...(new Set(d.questions.map((q) => q.toLowerCase())).size === d.questions.length ? [] : ["duplicate_question"]),
    ],
    sourceRefs: [{ kind: "check_in", id: p.checkInId }],
    fresh: p.fresh,
  };
}

/** Questions the coach might send. They are suggestions in an editable list: nothing here, or anywhere in lib/ai, can send one. */
export async function suggestQuestions(db: Db, coachId: string, coachName: string, checkInId: string, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<QuestionsOutcome> {
  const p = await prepare(db, coachId, coachName, checkInId, opts);
  if (isUnavailable(p)) return p;
  const out = await p.rt.runner.structured(questionsRequest({ input: p.input, model: p.rt.config.models.main, clientId: p.clientId, checkInId, fresh: opts.fresh }));
  if (out.status === "unavailable") return out;
  return { status: "ok", questions: out.data.questions, insightId: out.insightId, cached: out.cached, model: out.model };
}

/** The request for a congratulations draft, as data. The coach's example messages are quoted style data, wrapped like client text. */
export function congratsRequest(p: { facts: { firstName: string; coachFirstName: string; milestone: { title: string; detail: string } }; untrusted: UntrustedItem[]; model: string; clientId: string; key: string; fresh?: boolean; nonce?: string }): StructuredRequest<Congrats> {
  return {
    feature: "congrats_draft",
    kind: "congrats_draft",
    clientId: p.clientId,
    subjectKey: `congrats:${p.clientId}:${p.key}`,
    model: p.model,
    promptVersion: congrats.version,
    system: congrats.system,
    user: buildUserMessage("Draft the coach's congratulations for this milestone.", p.facts, p.untrusted, p.nonce ?? newNonce()),
    schema: congratsSchema,
    effort: "low",
    maxTokens: 2000,
    cacheInput: { facts: p.facts, texts: p.untrusted.map((u) => u.text) },
    numbersSource: `${JSON.stringify(p.facts)}\n${p.untrusted.map((u) => u.text).join("\n")}`,
    extraChecks: (d) => [...toneViolations(d.draft), ...(d.draft.length > 300 ? ["too_long"] : [])],
    sourceRefs: [{ kind: "client", id: p.clientId }],
    fresh: p.fresh,
  };
}

/** A congratulations for one milestone in the coach's own voice, to edit and send. The template draft is the fallback. */
export async function draftCongrats(db: Db, coachId: string, coachName: string, milestone: { clientId: string; key: string }, opts: { fresh?: boolean; settings?: CoachAiSettings } = {}): Promise<CongratsOutcome> {
  const { data: m } = await db.from("milestones").select("title, detail, client_id").eq("client_id", milestone.clientId).eq("key", milestone.key).maybeSingle();
  if (!m) return unavailable("not_found", "That milestone wasn't found.");
  const flags = await openFlagCategories(db, milestone.clientId);
  if (flags.length > 0) return unavailable("needs_human", "This one needs your own words.");

  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, milestone.clientId, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const [{ data: client }, style] = await Promise.all([db.from("clients").select("full_name").eq("id", milestone.clientId).maybeSingle(), loadStyleExamples(db)]);
  const facts = { firstName: firstName(client?.full_name ?? ""), coachFirstName: firstName(coachName), milestone: { title: m.title, detail: m.detail } };
  const untrusted: UntrustedItem[] = style.examples.map((text, i) => ({ label: `coach_example_${i + 1}`, text }));
  const out = await rt.runner.structured(congratsRequest({ facts, untrusted, model: rt.config.models.main, clientId: milestone.clientId, key: milestone.key, fresh: opts.fresh }));
  if (out.status === "unavailable") return out;
  return { status: "ok", draft: out.data.draft, insightId: out.insightId, cached: out.cached, model: out.model };
}
