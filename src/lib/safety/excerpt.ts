/**
 * Showing a coach WHY something was flagged: the few words around the phrase the keyword check matched. Pure string
 * handling. The caller only ever passes text the coach is already allowed to read (the database decides that), so an
 * excerpt can never expose more than the coach could open themselves.
 */

export interface Excerpt {
  before: string;
  /** The matched word or phrase, as the client wrote it. Empty when the phrase can't be found in the text. */
  match: string;
  after: string;
}

/** What a request-for-help flag stores in `matched`; there are no words to find. */
const NO_WORDS = new Set(["asked for help"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A case-insensitive pattern for a stored phrase: spaces match any whitespace, apostrophes match curly ones. */
function phraseRegex(phrase: string | null | undefined): RegExp | null {
  const p = phrase?.trim().toLowerCase();
  if (!p || NO_WORDS.has(p)) return null;
  const body = p
    .split(/\s+/)
    .map((w) => escape(w).replace(/'/g, "['’‘`´]"))
    .join("\\s+");
  // The screen matches word starts ("anorex"); show the whole word the client wrote.
  return new RegExp(`${body}[\\p{L}'’]*`, "iu");
}

/** Where the phrase sits in the text, or null. */
function find(text: string, phrase: string | null | undefined): { index: number; length: number } | null {
  const re = phraseRegex(phrase);
  const m = re ? re.exec(text) : null;
  return m ? { index: m.index, length: m[0].length } : null;
}

/** About `width` characters either side of the phrase, cut at word breaks. Null when there is no text. */
export function excerptAround(text: string | null | undefined, matched: string | null | undefined, width = 70): Excerpt | null {
  const t = text?.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const hit = find(t, matched);
  if (!hit) {
    // Nothing to point at: show the opening of the text so the coach still has something to read.
    return { before: "", match: "", after: t.length > width * 2 ? `${t.slice(0, width * 2).replace(/\s+\S*$/, "")}…` : t };
  }
  let from = Math.max(0, hit.index - width);
  let to = Math.min(t.length, hit.index + hit.length + width);
  if (from > 0) {
    const space = t.indexOf(" ", from);
    if (space !== -1 && space < hit.index) from = space + 1;
  }
  if (to < t.length) {
    const cut = t.lastIndexOf(" ", to);
    to = cut > hit.index + hit.length ? cut : to;
  }
  return {
    before: `${from > 0 ? "…" : ""}${t.slice(from, hit.index)}`,
    match: t.slice(hit.index, hit.index + hit.length),
    after: `${t.slice(hit.index + hit.length, to)}${to < t.length ? "…" : ""}`,
  };
}

/** Splits text into plain and highlighted runs for any of the phrases (used to mark the words in the full answer). */
export function highlightRuns(text: string, phrases: (string | null | undefined)[]): { text: string; hit: boolean }[] {
  const spans = phrases
    .map((p) => find(text, p))
    .filter((s): s is { index: number; length: number } => s !== null)
    .sort((a, b) => a.index - b.index);
  const runs: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.index < at) continue;
    if (s.index > at) runs.push({ text: text.slice(at, s.index), hit: false });
    runs.push({ text: text.slice(s.index, s.index + s.length), hit: true });
    at = s.index + s.length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), hit: false });
  return runs.length > 0 ? runs : [{ text, hit: false }];
}
