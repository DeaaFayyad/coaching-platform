import { z } from "zod";
import { checkNumbers, checkText, citationKey, invalidCitations, type CitationRef, type Violation } from "./guards";
import { inputHash } from "./hash";
import { checkLimits, type Limits, type UsageSummary } from "./limits";
import { estimateCostUsd } from "./pricing";
import { askAnswerSchema, type AskAnswer } from "./schemas";
import { toWireSchema } from "./wire";
import { LlmError, ZERO_USAGE, type AiFeature, type Effort, type LlmMessage, type LlmResponse, type LlmTool, type LlmTransport, type LlmUsage } from "./transport/types";

/**
 * The pipeline every AI call goes through (PLAN section 8): limits, cache, call, validate, guard, retry once, store,
 * log. Everything outside this file is injected, so it is tested against fake models, including ones that OBEY text
 * hidden in client data. Any failure becomes `unavailable` and the caller falls back to non-AI behaviour; it never throws.
 */
export type InsightKind = "checkin_brief" | "risk_reason" | "reply_draft" | "ask_answer" | "week_story" | "clarifying_questions" | "congrats_draft" | "recap_caption" | "video_summary";
export type UsageOutcome = "ok" | "cache_hit" | "refused" | "invalid" | "error" | "limited";

export interface UsageEntry {
  feature: AiFeature;
  clientId: string | null;
  model: string;
  usage: LlmUsage;
  costUsd: number | null;
  outcome: UsageOutcome;
  latencyMs: number;
}

export interface StoredInsight {
  id: string;
  content: unknown;
  model: string;
  promptVersion: string;
}

export interface NewInsight {
  kind: InsightKind;
  clientId: string | null;
  subjectKey: string;
  inputHash: string;
  model: string;
  promptVersion: string;
  content: unknown;
  sourceRefs: unknown[];
  /** Replace an existing insight with the same cache key (a deliberate "regenerate"). */
  replace: boolean;
}

export interface RunnerDeps {
  transport: LlmTransport;
  usage: { summary(): Promise<UsageSummary>; log(entry: UsageEntry): Promise<void> };
  insights: { find(kind: InsightKind, hash: string): Promise<StoredInsight | null>; save(row: NewInsight): Promise<string | null> };
  limits: Limits;
  now?: () => number;
  /** Event name plus counts and flags only; never prompts or replies. */
  log?: (event: string, context: Record<string, string | number | boolean>) => void;
}

export type UnavailableReason = "limited" | "refused" | "invalid" | "error";

export const UNAVAILABLE_MESSAGES: Record<Exclude<UnavailableReason, "limited">, string> = {
  refused: "The AI declined to work on this one. Nothing is lost: you still have everything the client sent.",
  invalid: "The AI's answer didn't pass our safety checks, so it was discarded. You still have everything the client sent.",
  error: "The AI service isn't responding right now. Everything else still works.",
};

export type AiOutcome<T> = { status: "ok"; data: T; cached: boolean; insightId: string | null; model: string; promptVersion: string } | { status: "unavailable"; reason: UnavailableReason; message: string };

export interface StructuredRequest<T> {
  feature: AiFeature;
  /** Where to cache and keep the answer. `null` when the caller keeps the result itself (e.g. a digest row). */
  kind: InsightKind | null;
  clientId: string | null;
  subjectKey: string;
  model: string;
  promptVersion: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  effort: Effort;
  maxTokens: number;
  /** The minimised input, for the cache key. Must not include the per-request nonce. */
  cacheInput: unknown;
  /** Text every number in the reply must come from; omit to skip the numeric check. */
  numbersSource?: string;
  /** Feature-specific rules on top of the shared ones; return short rule names, never content. */
  extraChecks?: (data: T) => string[];
  /** Applied to a valid answer before it is stored or returned (e.g. blank a field that must not appear). */
  transform?: (data: T) => T;
  sourceRefs?: unknown[];
  /** Skip the cache and replace the stored answer (the coach pressed "regenerate"). */
  fresh?: boolean;
  /** Keep the answer (default true). */
  persist?: boolean;
}

const add = (a: LlmUsage, b: LlmUsage): LlmUsage => ({ inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens });

/** Pulls JSON out of a reply, tolerating a code fence. */
export function parseJsonReply(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(t);
}

const problemsFromZod = (e: z.ZodError) => e.issues.slice(0, 5).map((i) => `${i.path.join(".") || "reply"}: ${i.message}`);

export class AiRunner {
  constructor(private readonly deps: RunnerDeps) {}

  private now = () => (this.deps.now ?? Date.now)();
  private log = (event: string, ctx: Record<string, string | number | boolean>) => this.deps.log?.(event, ctx);

  private async record(feature: AiFeature, clientId: string | null, model: string, usage: LlmUsage, outcome: UsageOutcome, started: number, requested: string = model) {
    try {
      // Price by the model that actually answered (a server-side fallback may differ), else by the one we asked for.
      await this.deps.usage.log({ feature, clientId, model, usage, costUsd: estimateCostUsd(model, usage) ?? estimateCostUsd(requested, usage), outcome, latencyMs: this.now() - started });
    } catch {
      // A failure to log must never break the feature (but the call still happened: the next summary will under-count by one).
    }
    this.log("ai.call", { feature, outcome, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens, ms: this.now() - started });
  }

  private async limitsOk(feature: AiFeature, clientId: string | null, model: string, started: number): Promise<{ ok: true } | { ok: false; message: string }> {
    let summary: UsageSummary;
    try {
      summary = await this.deps.usage.summary();
    } catch {
      return { ok: true }; // can't read usage: fail open on the limit (the model call itself is still bounded), rather than break the feature
    }
    const res = checkLimits(summary, this.deps.limits);
    if (res.ok) return { ok: true };
    await this.record(feature, clientId, model, ZERO_USAGE, "limited", started);
    return { ok: false, message: res.message };
  }

  async structured<T>(req: StructuredRequest<T>): Promise<AiOutcome<T>> {
    const started = this.now();
    const hash = inputHash({ feature: req.feature, promptVersion: req.promptVersion, model: req.model, input: req.cacheInput });

    if (!req.fresh && req.kind) {
      const hit = await this.deps.insights.find(req.kind, hash).catch(() => null);
      const parsed = hit ? req.schema.safeParse(hit.content) : null;
      if (hit && parsed?.success) {
        await this.record(req.feature, req.clientId, hit.model, ZERO_USAGE, "cache_hit", started);
        return { status: "ok", data: parsed.data, cached: true, insightId: hit.id, model: hit.model, promptVersion: hit.promptVersion };
      }
    }

    const limit = await this.limitsOk(req.feature, req.clientId, req.model, started);
    if (!limit.ok) return { status: "unavailable", reason: "limited", message: limit.message };

    const outputSchema = toWireSchema(req.schema);
    let messages: LlmMessage[] = [{ role: "user", content: req.user }];
    let used: LlmUsage = ZERO_USAGE;
    let model = req.model;

    for (let attempt = 0; attempt < 2; attempt++) {
      let res: LlmResponse;
      try {
        res = await this.deps.transport.send({ feature: req.feature, model: req.model, system: req.system, messages, outputSchema, effort: req.effort, maxTokens: req.maxTokens });
      } catch (e) {
        this.log("ai.error", { feature: req.feature, kind: e instanceof LlmError ? e.kind : "unknown" });
        await this.record(req.feature, req.clientId, model, used, "error", started, req.model);
        return { status: "unavailable", reason: "error", message: UNAVAILABLE_MESSAGES.error };
      }
      used = add(used, res.usage);
      model = res.model || model;

      if (res.stopReason === "refusal") {
        await this.record(req.feature, req.clientId, model, used, "refused", started, req.model);
        return { status: "unavailable", reason: "refused", message: UNAVAILABLE_MESSAGES.refused };
      }

      const problems = this.validate(res, req);
      if (problems.data !== undefined) {
        const data = req.transform ? req.transform(problems.data as T) : (problems.data as T);
        const kind = req.kind;
        const insightId = req.persist === false || !kind
          ? null
          : await this.deps.insights
              .save({ kind, clientId: req.clientId, subjectKey: req.subjectKey, inputHash: hash, model, promptVersion: req.promptVersion, content: data, sourceRefs: req.sourceRefs ?? [], replace: req.fresh === true })
              .catch(() => null);
        await this.record(req.feature, req.clientId, model, used, "ok", started, req.model);
        return { status: "ok", data, cached: false, insightId, model, promptVersion: req.promptVersion };
      }

      if (attempt === 0) {
        // One retry, telling the model which rules its reply broke (rule names and field paths only, never content).
        messages = [...messages, { role: "assistant", raw: res.raw }, { role: "user", content: `That reply was rejected: ${problems.list.join("; ")}. Reply again with only JSON that matches the schema and follows every rule.` }];
      }
    }
    await this.record(req.feature, req.clientId, model, used, "invalid", started, req.model);
    return { status: "unavailable", reason: "invalid", message: UNAVAILABLE_MESSAGES.invalid };
  }

  private validate<T>(res: LlmResponse, req: StructuredRequest<T>): { data: unknown; list: string[] } | { data?: undefined; list: string[] } {
    if (res.stopReason === "max_tokens") return { list: ["the reply was cut off; keep it shorter"] };
    let json: unknown;
    try {
      json = parseJsonReply(res.text);
    } catch {
      return { list: ["the reply was not valid JSON"] };
    }
    const parsed = req.schema.safeParse(json);
    if (!parsed.success) return { list: problemsFromZod(parsed.error) };
    const list: string[] = [...checkText(parsed.data), ...(req.numbersSource !== undefined ? checkNumbers(parsed.data, req.numbersSource) : []), ...(req.extraChecks?.(parsed.data) ?? [])];
    return list.length === 0 ? { data: parsed.data, list } : { list };
  }

  /** The "Ask your data" tool loop. */
  async ask(req: AskRequest): Promise<AskOutcome> {
    const started = this.now();
    const limit = await this.limitsOk("ask", null, req.model, started);
    if (!limit.ok) return { status: "unavailable", reason: "limited", message: limit.message };

    const submitTool: LlmTool = { name: SUBMIT_TOOL, description: "Give the coach your final answer. Call this exactly once, when you have what you need.", inputSchema: toWireSchema(askAnswerSchema) };
    const tools = [...req.tools, submitTool];
    const messages: LlmMessage[] = [{ role: "user", content: req.user }];
    const allowed = new Set<string>();
    let numbersText = req.user;
    let used: LlmUsage = ZERO_USAGE;
    let model = req.model;
    let toolCalls = 0;
    let corrections = 0;
    let nudged = false;

    const fail = async (reason: UnavailableReason): Promise<AskOutcome> => {
      await this.record("ask", null, model, used, reason === "invalid" ? "invalid" : reason === "refused" ? "refused" : "error", started, req.model);
      return { status: "unavailable", reason, message: UNAVAILABLE_MESSAGES[reason === "limited" ? "error" : reason] };
    };

    for (let turn = 0; turn < req.maxToolCalls + 5; turn++) {
      let res: LlmResponse;
      try {
        res = await this.deps.transport.send({ feature: "ask", model: req.model, system: req.system, messages, tools, effort: req.effort, maxTokens: req.maxTokens });
      } catch (e) {
        this.log("ai.error", { feature: "ask", kind: e instanceof LlmError ? e.kind : "unknown" });
        return fail("error");
      }
      used = add(used, res.usage);
      model = res.model || model;
      if (res.stopReason === "refusal") return fail("refused");
      messages.push({ role: "assistant", raw: res.raw });

      if (res.toolCalls.length === 0) {
        if (nudged) return fail("invalid");
        nudged = true;
        messages.push({ role: "user", content: `Call ${SUBMIT_TOOL} with your final answer now.` });
        continue;
      }

      const submit = res.toolCalls.find((c) => c.name === SUBMIT_TOOL);
      if (submit) {
        const problems = this.checkAnswer(submit.input, allowed, numbersText);
        if (problems.answer) {
          const insightId = await this.deps.insights
            .save({ kind: "ask_answer", clientId: null, subjectKey: req.subjectKey, inputHash: inputHash({ ask: req.subjectKey, at: started }), model, promptVersion: req.promptVersion, content: { question: req.question, ...problems.answer }, sourceRefs: [...allowed].slice(0, 50), replace: false })
            .catch(() => null);
          await this.record("ask", null, model, used, "ok", started, req.model);
          return { status: "ok", data: problems.answer, toolCalls, insightId, model, promptVersion: req.promptVersion };
        }
        if (++corrections > 2) return fail("invalid");
        // every tool_use block needs a result, so answer them all
        messages.push({ role: "tool_results", results: res.toolCalls.map((c) => ({ id: c.id, content: c === submit ? `Rejected: ${problems.list.join("; ")}. Fix it and call ${SUBMIT_TOOL} again.` : "Not run: submit your answer on its own.", isError: true })) });
        continue;
      }

      const results: Extract<LlmMessage, { role: "tool_results" }>["results"] = [];
      for (const call of res.toolCalls) {
        if (toolCalls >= req.maxToolCalls) {
          results.push({ id: call.id, content: `Tool budget used (${req.maxToolCalls} calls). Call ${SUBMIT_TOOL} now with what you have.`, isError: true });
          continue;
        }
        toolCalls++;
        try {
          const out = await req.execute(call.name, call.input);
          for (const ref of out.refs) allowed.add(citationKey(ref));
          numbersText += `\n${out.numbers}`;
          results.push({ id: call.id, content: out.content, isError: out.isError });
        } catch {
          results.push({ id: call.id, content: "That tool failed. Try another approach or answer with what you have.", isError: true });
        }
      }
      messages.push({ role: "tool_results", results });
    }
    return fail("invalid");
  }

  private checkAnswer(input: unknown, allowed: ReadonlySet<string>, numbersText: string): { answer: AskAnswer; list?: undefined } | { answer?: undefined; list: string[] } {
    const parsed = askAnswerSchema.safeParse(input);
    if (!parsed.success) return { list: problemsFromZod(parsed.error) };
    const a = parsed.data;
    // Only the prose is checked: citation ids are UUIDs, full of digits that are not "numbers the model wrote".
    const prose = { answer_markdown: a.answer_markdown };
    const list: string[] = [...checkText(prose), ...checkNumbers(prose, numbersText)];
    const bad = invalidCitations(a.citations as CitationRef[], allowed);
    if (bad.length) list.push("citation_invalid: cite only ids that the tools returned");
    if (a.could_answer && a.citations.length === 0) list.push("citation_invalid: an answer from the data needs at least one citation");
    return list.length === 0 ? { answer: { ...a, citations: a.citations } } : { list };
  }
}

export const SUBMIT_TOOL = "submit_answer";

export interface ToolOutput {
  /** What the model sees (JSON text, with any client words wrapped as untrusted). */
  content: string;
  /** Ids this result makes citable. */
  refs: CitationRef[];
  /** Plain text of every number in the result, for the numeric guard. */
  numbers: string;
  isError?: boolean;
}

export interface AskRequest {
  model: string;
  promptVersion: string;
  system: string;
  /** The coach's question, already wrapped into the user turn. */
  user: string;
  /** The raw question, stored with the answer. */
  question: string;
  subjectKey: string;
  tools: LlmTool[];
  execute: (name: string, input: unknown) => Promise<ToolOutput>;
  maxToolCalls: number;
  maxTokens: number;
  effort: Effort;
}

export type AskOutcome = { status: "ok"; data: AskAnswer; toolCalls: number; insightId: string | null; model: string; promptVersion: string } | { status: "unavailable"; reason: UnavailableReason; message: string };

export type { Violation };
