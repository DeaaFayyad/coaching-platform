import { createHash } from "node:crypto";

/** JSON with object keys sorted at every level, so the same input always hashes the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The cache key for an AI call: same feature, prompt version, model and input means the same stored answer. */
export const inputHash = (parts: Record<string, unknown>): string => createHash("sha256").update(canonical(parts)).digest("hex");
