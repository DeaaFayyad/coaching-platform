import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { LlmError, type LlmMessage, type LlmRequest, type LlmResponse, type LlmTransport, type StopReason } from "./types";

/**
 * Models that accept server-side refusal fallback. A fallback only reruns a request the safety classifiers declined
 * (rare for coaching text); it is on by default and `AI_REFUSAL_FALLBACK=0` switches it off (D-093). Haiku has none,
 * and an unlisted model simply isn't sent the parameter.
 */
const FALLBACK_MODELS = new Set(["claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

interface RawBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}
interface RawMessage {
  content: RawBlock[];
  stop_reason: string | null;
  model: string;
  usage: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null };
}

const toApiMessages = (messages: LlmMessage[]) =>
  messages.map((m) => {
    if (m.role === "assistant") return { role: "assistant" as const, content: m.raw };
    if (m.role === "tool_results") {
      return { role: "user" as const, content: m.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) };
    }
    return { role: "user" as const, content: m.content };
  });

const STOP: Record<string, StopReason> = { end_turn: "end", stop_sequence: "end", tool_use: "tool_use", max_tokens: "max_tokens", refusal: "refusal" };

function toLlmError(e: unknown): LlmError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new LlmError("auth");
  if (e instanceof Anthropic.RateLimitError) return new LlmError("rate_limit");
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new LlmError("timeout");
  if (e instanceof Anthropic.BadRequestError) return new LlmError("bad_request");
  if (e instanceof Anthropic.InternalServerError) return new LlmError("server");
  return new LlmError("unknown");
}

export class AnthropicTransport implements LlmTransport {
  readonly name = "anthropic";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly refusalFallback: boolean,
  ) {
    // One attempt per call plus the SDK's own two retries on 429/5xx; a hard ceiling so a hung call can't hang a page.
    this.client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 2 });
  }

  async send(req: LlmRequest): Promise<LlmResponse> {
    const body: Record<string, unknown> = {
      model: req.model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: toApiMessages(req.messages),
      // No `thinking` (adaptive is the default on these models) and no sampling parameters (rejected by current models).
      output_config: { effort: req.effort, ...(req.outputSchema ? { format: { type: "json_schema", schema: req.outputSchema } } : {}) },
    };
    if (req.tools?.length) {
      // `auto`, not forced: forced tool use is rejected on current models. strict keeps every call's arguments schema-valid.
      body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema, strict: true }));
      body.tool_choice = { type: "auto" };
    }

    let message: RawMessage;
    try {
      message = (
        this.refusalFallback && FALLBACK_MODELS.has(req.model)
          ? await this.client.beta.messages.create({ ...body, betas: [FALLBACK_BETA], fallbacks: "default" } as never)
          : await this.client.messages.create(body as never)
      ) as unknown as RawMessage;
    } catch (e) {
      throw toLlmError(e);
    }

    return {
      text: message.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join(""),
      toolCalls: message.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id ?? "", name: b.name ?? "", input: b.input })),
      stopReason: STOP[message.stop_reason ?? ""] ?? "other",
      raw: message.content,
      usage: { inputTokens: message.usage.input_tokens ?? 0, outputTokens: message.usage.output_tokens ?? 0, cacheReadTokens: message.usage.cache_read_input_tokens ?? 0 },
      model: message.model,
    };
  }
}
