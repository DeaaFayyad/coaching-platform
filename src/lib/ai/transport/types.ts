
export type AiFeature = "checkin_brief" | "risk_reason" | "reply_draft" | "weekly_digest" | "ask" | "week_story" | "clarifying_questions" | "congrats_draft" | "recap_caption" | "video_summary";
export type Effort = "low" | "medium" | "high";

export interface LlmTool {
  name: string;
  description: string;
  /** JSON Schema for the arguments (closed objects only). */
  inputSchema: Record<string, unknown>;
}

export type LlmMessage =
  | { role: "user"; content: string }
  | { role: "tool_results"; results: { id: string; content: string; isError?: boolean }[] }
  /** The model's previous turn, exactly as it came back (so thinking blocks survive): echoed, never edited. */
  | { role: "assistant"; raw: unknown };

export interface LlmRequest {
  feature: AiFeature;
  model: string;
  system: string;
  messages: LlmMessage[];
  tools?: LlmTool[];
  /** JSON Schema the final text must match (structured output). */
  outputSchema?: Record<string, unknown>;
  effort: Effort;
  maxTokens: number;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

export type StopReason = "end" | "tool_use" | "max_tokens" | "refusal" | "other";

export interface LlmResponse {
  text: string;
  toolCalls: { id: string; name: string; input: unknown }[];
  stopReason: StopReason;
  raw: unknown;
  usage: LlmUsage;
  model: string;
}

/** The one seam between our code and a model: the real API, the demo mock, or a test double. */
export interface LlmTransport {
  readonly name: string;
  send(request: LlmRequest): Promise<LlmResponse>;
}

export type LlmErrorKind = "auth" | "rate_limit" | "timeout" | "server" | "bad_request" | "unknown";

/** Any failure to get a usable answer from the model service. Carries no prompt or response text. */
export class LlmError extends Error {
  constructor(
    public readonly kind: LlmErrorKind,
    message = kind,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export const ZERO_USAGE: LlmUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
