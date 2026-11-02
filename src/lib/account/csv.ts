/**
 * CSV for a client's export. A cell that starts with = + - @ (or a tab or return) is run as a formula by Excel and
 * Sheets, so a client who typed "=HYPERLINK(...)" into a note could attack whoever opens their export. Text cells
 * like that get a leading apostrophe; real numbers are left alone. The file starts with a byte-order mark so Excel
 * reads the accents and emoji in names and notes correctly.
 */
const BOM = String.fromCharCode(0xfeff);
const FORMULA_START = /^[=+\-@\t\r]/;

export function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (typeof value === "number" || typeof value === "bigint") text = String(value);
  else if (typeof value === "boolean") text = value ? "true" : "false";
  else if (typeof value === "string") text = FORMULA_START.test(value) ? `'${value}` : value;
  else text = JSON.stringify(value); // json columns
  if (typeof value === "object" && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Columns are the union across rows, in order of first appearance. */
export function toCsv(rows: Record<string, unknown>[]): string {
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  if (columns.length === 0) return BOM;
  const lines = [columns.map(cell).join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))];
  return `${BOM}${lines.join("\r\n")}\r\n`;
}
