import type { Json } from "./types";

/** Values we've validated with Zod and know to be plain JSON, handed to a jsonb column or RPC argument. */
export const toJson = (value: unknown): Json => value as Json;
