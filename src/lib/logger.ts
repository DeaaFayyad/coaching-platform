 

/**
 * Privacy-preserving logger. Health data must never reach logs, so:
 *  - callers pass an event name plus a flat bag of primitives (IDs, counts, codes);
 *  - any key that looks like it could carry personal content is dropped;
 *  - long strings are dropped (an ID is ~36 chars; prose is not).
 */
export type LogMeta = Record<string, string | number | boolean | null | undefined>;

const SENSITIVE_KEY = /e-?mail|name|text|body|note|message|content|password|token|secret|phone|address|answer|prompt|comment|reply|goal|caption/i;
const MAX_STRING = 64;

export function scrubMeta(meta?: LogMeta): LogMeta {
  const out: LogMeta = {};
  if (!meta) return out;
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (typeof value === "string" && value.length > MAX_STRING) continue;
    out[key] = value;
  }
  return out;
}

type Level = "debug" | "info" | "warn" | "error";

function emit(level: Level, event: string, meta?: LogMeta) {
  if (process.env.NODE_ENV === "test") return;
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const line = JSON.stringify({ level, event, ...scrubMeta(meta), at: new Date().toISOString() });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (event: string, meta?: LogMeta) => emit("debug", event, meta),
  info: (event: string, meta?: LogMeta) => emit("info", event, meta),
  warn: (event: string, meta?: LogMeta) => emit("warn", event, meta),
  error: (event: string, meta?: LogMeta) => emit("error", event, meta),
};
