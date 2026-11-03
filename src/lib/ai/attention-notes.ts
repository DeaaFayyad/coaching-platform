/**
 * The AI brief may flag a category ("injury") and say why, pointing at the client's own words. This is the check between the model
 * and the coach's screen: the words it quotes are shown only if they really appear, word for word, in what the client wrote (the
 * real text is what is kept, not the model's copy). Anything it cannot back up is dropped, so a quote on screen is always the
 * client's own. Pure.
 */
export interface AttentionNote {
  category: string;
  quote: string;
  why: string;
}

const MIN_QUOTE = 6;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The quote as it appears in one of the texts (the client's real wording), or null when it does not appear. */
export function findQuote(quote: string, texts: string[]): string | null {
  const words = quote
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/^[\s"'…]+|[\s"'…]+$/g, "")
    .replace(/\.\.\.$/, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.join(" ").length < MIN_QUOTE) return null;
  // Curly and straight quotes and dashes are the same to a reader.
  const loose = (w: string) =>
    escape(w)
      .replace(/['’‘]/g, "['’‘]")
      .replace(/["“”]/g, '["“”]')
      .replace(/[-–—]/g, "[-–—]");
  const re = new RegExp(words.map(loose).join("\\s+"), "i");
  for (const t of texts) {
    const m = re.exec(t);
    if (m) return m[0];
  }
  return null;
}

export interface CheckedNote {
  category: string;
  /** What the AI said, as one plain sentence. */
  reason: string;
  /** The client's own words, verified. Null when the model's quote could not be found in what the client wrote. */
  excerpt: string | null;
}

/** For each flagged category, its reason and its verified excerpt (a category with no note gets neither). */
export function checkNotes(categories: string[], notes: AttentionNote[], texts: string[]): Map<string, CheckedNote> {
  const out = new Map<string, CheckedNote>();
  for (const category of categories) {
    const note = notes.find((n) => n.category === category);
    if (!note) continue;
    out.set(category, { category, reason: note.why.trim().slice(0, 300), excerpt: findQuote(note.quote, texts)?.slice(0, 400) ?? null });
  }
  return out;
}
