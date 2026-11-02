import { z } from "zod";

/**
 * Turns a Zod schema into the JSON Schema we send to the API (for structured output and for tool inputs).
 * The API's structured-output subset rejects length, range and pattern keywords, so they are removed here; the
 * original Zod schema is still what every reply is validated against, so nothing is loosened (D-092).
 */
const UNSUPPORTED = new Set(["minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "pattern", "format", "uniqueItems", "minProperties", "maxProperties", "$schema", "default", "examples"]);

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (UNSUPPORTED.has(k)) continue;
      out[k] = strip(v);
    }
    // Every object must be closed, and every property required: the model returns all fields (use null for "none").
    if (out.type === "object" && out.properties && typeof out.properties === "object") {
      out.additionalProperties = false;
      out.required = Object.keys(out.properties as object);
    }
    return out;
  }
  return node;
}

export function toWireSchema(schema: z.ZodType): Record<string, unknown> {
  return strip(z.toJSONSchema(schema, { target: "draft-7", io: "output" })) as Record<string, unknown>;
}
