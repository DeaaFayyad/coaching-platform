import "server-only";
import type { StoredRisk } from "@/lib/data/risk";
import { firstName } from "../names";
import { buildUserMessage } from "../prompt-format";
import { riskReason } from "../prompts/risk-reason";
import type { AiRuntime } from "../runtime";
import { riskReasonSchema } from "../schemas";
import { newNonce } from "../untrusted";
import { unavailable, type FeatureUnavailable } from "./shared";

export type RiskReasonOutcome = { status: "ok"; reason: string; cached: boolean } | FeatureUnavailable;

/**
 * (b): the rules produce the score and the signals; the model only puts them into one sentence. Its input is counts
 * and the app's own signal sentences, so there is no client-written text here to be tricked by.
 */
export async function explainRisk(runtime: AiRuntime, client: { id: string; fullName: string }, risk: StoredRisk): Promise<RiskReasonOutcome> {
  if (risk.signals.length === 0) return unavailable("not_found", "There is nothing to explain.");
  const facts = { firstName: firstName(client.fullName), score: risk.score, level: risk.level, signals: risk.signals.slice(0, 3).map((s) => ({ detail: s.detail, points: s.points })) };
  const out = await runtime.runner.structured({
    feature: "risk_reason",
    kind: "risk_reason",
    clientId: client.id,
    subjectKey: `risk:${client.id}:${risk.scoredOn}`,
    model: runtime.config.models.fast,
    promptVersion: riskReason.version,
    system: riskReason.system,
    user: buildUserMessage("Explain why this client was flagged.", facts, [], newNonce()),
    schema: riskReasonSchema,
    effort: "low",
    maxTokens: 1500,
    cacheInput: { facts, on: risk.scoredOn },
    numbersSource: JSON.stringify(facts),
    sourceRefs: [{ kind: "client", id: client.id }],
  });
  return out.status === "ok" ? { status: "ok", reason: out.data.reason, cached: out.cached } : out;
}

