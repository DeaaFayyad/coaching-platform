import "server-only";
import { firstName } from "../names";
import { buildUserMessage } from "../prompt-format";
import { weeklyDigest } from "../prompts/weekly-digest";
import type { AiRuntime } from "../runtime";
import { digestSchema, type DigestText } from "../schemas";
import { newNonce } from "../untrusted";
import { unavailable, type FeatureUnavailable } from "./shared";

export type DigestWordsOutcome = { status: "ok"; text: DigestText; model: string; promptVersion: string } | FeatureUnavailable;

/**
 * (d): wording for a weekly digest. Its entire input is the client's first name and the computed stats, so there is no
 * client-written text for it to be tricked by, and every number it writes has to be one of those stats. The caller keeps
 * the result in a DRAFT that a coach must approve; this module cannot release anything.
 */
export async function draftDigestWords(runtime: AiRuntime, client: { id: string; fullName: string }, stats: unknown): Promise<DigestWordsOutcome> {
  const facts = { firstName: firstName(client.fullName), stats };
  const out = await runtime.runner.structured({
    feature: "weekly_digest",
    kind: null,
    clientId: client.id,
    subjectKey: `digest:${client.id}`,
    model: runtime.config.models.fast,
    promptVersion: weeklyDigest.version,
    system: weeklyDigest.system,
    user: buildUserMessage("Write the wording for this client's weekly summary.", facts, [], newNonce()),
    schema: digestSchema,
    effort: "low",
    maxTokens: 2500,
    cacheInput: facts,
    numbersSource: JSON.stringify(facts),
  });
  if (out.status === "unavailable") return out;
  return out.data.headline ? { status: "ok", text: out.data, model: out.model, promptVersion: out.promptVersion } : unavailable("invalid", "The AI returned an empty summary.");
}
