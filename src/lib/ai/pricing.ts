/**
 * Estimated prices, USD per million tokens. An ESTIMATE for the coach's own cost log (D-094): check the Anthropic
 * pricing page before relying on it, and add any model you switch to. A model not listed is logged with no cost
 * rather than a wrong one.
 */
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-fable-5": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1 },
};

/** Rough USD to AUD for showing coaches a cost in dollars they recognise. An estimate, not a quote. */
export const USD_TO_AUD = 1.55;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

/** Dated variants of a model id ("claude-opus-5-5-20261001") price like the base model. */
const baseModel = (model: string) => model.replace(/-\d{8}$/, "");

export function estimateCostUsd(model: string, u: TokenUsage): number | null {
  if (u.inputTokens + u.outputTokens + u.cacheReadTokens === 0) return 0; // nothing used, nothing owed, whatever the model
  const p = PRICES_USD_PER_MTOK[model] ?? PRICES_USD_PER_MTOK[baseModel(model)];
  if (!p) return null;
  const usd = (u.inputTokens * p.input + u.outputTokens * p.output + u.cacheReadTokens * p.cacheRead) / 1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
