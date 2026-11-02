/**
 * Was a sent message the coach's own words, a lightly edited AI draft, or an unedited one? It is recorded on the
 * message (`draft_source`) and decides whether it can ever be used as a sample of the coach's voice (D-099).
 * Conservative on purpose: if a meaningful part of the draft survives, it counts as AI-assisted.
 */
export type DraftSource = "ai_edited" | "ai_unedited";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const words = (s: string) => new Set(norm(s).split(/[^\p{L}\p{N}']+/u).filter((w) => w.length > 2));

export function draftSource(draft: string | null | undefined, sent: string): DraftSource | null {
  if (!draft || norm(draft) === "") return null;
  if (norm(draft) === norm(sent)) return "ai_unedited";
  const a = words(draft);
  const b = words(sent);
  if (a.size === 0 || b.size === 0) return null;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  const jaccard = shared / (a.size + b.size - shared);
  return jaccard >= 0.25 ? "ai_edited" : null;
}
