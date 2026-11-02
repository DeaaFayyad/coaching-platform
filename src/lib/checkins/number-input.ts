/**
 * Helpers for a free-typed number field. The field must keep the TEXT the person typed (not the parsed number),
 * otherwise "81." is re-rendered as "81" and the decimal point is lost before the next digit arrives.
 */

/** Keeps digits and one decimal separator; accepts a comma (many phones show one) and stores it as a dot. */
export function sanitiseNumberText(raw: string): string {
  const cleaned = raw.replace(",", ".").replace(/[^0-9.]/g, "");
  const firstDot = cleaned.indexOf(".");
  return firstDot === -1 ? cleaned : cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

/** The number a text represents, or null if it is empty or not (yet) a number, e.g. "" or ".". "81." is 81. */
export function parseNumberText(text: string): number | null {
  if (text === "" || text === ".") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
