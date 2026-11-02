import type { RangeKey } from "./snapshot";

/** The range from a link's query string; anything unrecognised means "since I started". */
export function parseRange(value: string | undefined): RangeKey {
  return value === "12w" || value === "4w" ? value : "since_start";
}
