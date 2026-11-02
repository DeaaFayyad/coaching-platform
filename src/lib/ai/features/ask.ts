import "server-only";
import { formatDMY, todayIn } from "@/lib/format/au";
import { supabaseAskData } from "../ask-data";
import { ASK_TOOLS, MAX_TOOL_CALLS, createExecutor } from "../ask-tools";
import { buildUserMessage } from "../prompt-format";
import { ask } from "../prompts/ask";
import { aiAvailability, createRuntime, getAiSettings, type CoachAiSettings } from "../runtime";
import type { AskAnswer } from "../schemas";
import { newNonce } from "../untrusted";
import { unavailable, type Db, type FeatureUnavailable } from "./shared";

import { MAX_QUESTION_CHARS } from "../limits-constants";

export { MAX_QUESTION_CHARS };

export interface AskCitation {
  kind: "client" | "check_in";
  id: string;
  label: string;
}

export type AskFeatureOutcome = { status: "ok"; answer: AskAnswer; citations: AskCitation[]; toolCalls: number; insightId: string | null } | FeatureUnavailable;

/** (e): a tool-using answer to a question about the coach's own clients, with every claim tied to a source. */
export async function askData(db: Db, coachId: string, timeZone: string, question: string, opts: { settings?: CoachAiSettings } = {}): Promise<AskFeatureOutcome> {
  const settings = opts.settings ?? (await getAiSettings(db, coachId));
  const availability = await aiAvailability(db, coachId, undefined, settings);
  if (!availability.ok) return unavailable(availability.reason, availability.message);
  const rt = createRuntime(db, coachId, settings);
  if (!rt) return unavailable("not_configured", "AI isn't set up on this deployment.");

  const today = todayIn(timeZone);
  const nonce = newNonce();
  const executor = createExecutor(supabaseAskData(db, { today, timeZone }), nonce);
  const q = question.trim().slice(0, MAX_QUESTION_CHARS);
  // The question is the coach's own (they are signed in), so it is the task rather than quoted data; the tools are what keep it safe.
  const user = `${buildUserMessage("Answer the coach's question using the tools.", { today: formatDMY(today) }, [], nonce)}\n\nQuestion: ${q}`;

  const out = await rt.runner.ask({
    model: rt.config.models.main,
    promptVersion: ask.version,
    system: ask.system,
    user,
    question: q,
    subjectKey: `ask:${crypto.randomUUID()}`,
    tools: ASK_TOOLS,
    execute: executor.execute,
    maxToolCalls: MAX_TOOL_CALLS,
    maxTokens: 6000,
    effort: "medium",
  });
  if (out.status === "unavailable") return out;
  const labels = executor.labels();
  const citations = out.data.citations.map((c) => ({ kind: c.kind, id: c.id, label: labels.get(`${c.kind}:${c.id.toLowerCase()}`) ?? "Source" }));
  return { status: "ok", answer: out.data, citations, toolCalls: out.toolCalls, insightId: out.insightId };
}
