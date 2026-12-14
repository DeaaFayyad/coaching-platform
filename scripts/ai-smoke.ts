/**
 * `npm run ai:smoke`: one real request to the real model service, through the app's own adapter, prompt and reply schema
 * for a check-in brief, about a made-up client. Sends nothing without ANTHROPIC_API_KEY, and never prints the key, the
 * prompt or the reply.
 */
import { AnthropicTransport } from "../src/lib/ai/transport/anthropic";
import { LlmError } from "../src/lib/ai/transport/types";
import { checkInBrief } from "../src/lib/ai/prompts/checkin-brief";
import { buildUserMessage } from "../src/lib/ai/prompt-format";
import { parseJsonReply } from "../src/lib/ai/runner-core";
import { briefSchema } from "../src/lib/ai/schemas";
import { newNonce } from "../src/lib/ai/untrusted";
import { toWireSchema } from "../src/lib/ai/wire";

async function main() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    console.log("SKIPPED: ANTHROPIC_API_KEY is not set, so nothing was sent.");
    console.log("NOT VERIFIED: that the real model accepts the app's requests, or that its replies pass the app's checks.");
    return;
  }
  // The same default as src/lib/ai/config.ts.
  const model = process.env.AI_MODEL || "claude-opus-5-5";
  const facts = { weekOf: "07/12/2026", goal: "strength", answers: { energy: "8 of 10", sleep: "6 of 10", sessions: "3 of 3" }, safetyFlags: [] };
  const user = buildUserMessage("Brief the coach on this check-in.", facts, [{ label: "What went well", text: "All three sessions done. Squats felt strong." }], newNonce());

  const transport = new AnthropicTransport(key, process.env.AI_REFUSAL_FALLBACK !== "0");
  const reply = await transport.send({ feature: "checkin_brief", model, system: checkInBrief.system, messages: [{ role: "user", content: user }], outputSchema: toWireSchema(briefSchema), effort: "low", maxTokens: 3000 });
  if (reply.stopReason !== "end") throw new Error(`the reply did not finish (${reply.stopReason})`);
  if (!briefSchema.safeParse(parseJsonReply(reply.text)).success) throw new Error("the reply did not match the check-in brief schema");

  console.log(`PASS: a check-in brief came back from ${reply.model} and matched the app's schema.`);
  console.log(`Tokens: ${reply.usage.inputTokens} in, ${reply.usage.outputTokens} out.`);
  console.log("NOT VERIFIED by this: the other AI features, prompt quality, or behaviour under limits.");
  if (process.env.AI_PROVIDER === "mock") console.log("Note: AI_PROVIDER=mock in your settings, so the app itself is still using the stand-in.");
}

main().catch((err) => {
  console.error(`FAIL: ${err instanceof LlmError ? `the model service refused or failed (${err.kind})` : err instanceof Error ? err.message : "unknown error"}`);
  process.exit(1);
});
