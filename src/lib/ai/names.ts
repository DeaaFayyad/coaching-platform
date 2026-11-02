/** First name only: the most the model ever learns about who someone is (D-090). */
export const firstName = (full: string): string => full.trim().split(/\s+/)[0] || "Client";

/**
 * Display names for a coach's clients: first names, with a last initial added only where two share a first name,
 * so "Sam" and "Sam" can be told apart without sending surnames.
 */
export function displayNames(clients: { id: string; fullName: string }[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const c of clients) counts.set(firstName(c.fullName).toLowerCase(), (counts.get(firstName(c.fullName).toLowerCase()) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const c of clients) {
    const first = firstName(c.fullName);
    const parts = c.fullName.trim().split(/\s+/);
    const initial = parts.length > 1 ? `${parts[parts.length - 1][0].toUpperCase()}.` : "";
    out.set(c.id, (counts.get(first.toLowerCase()) ?? 0) > 1 && initial ? `${first} ${initial}` : first);
  }
  return out;
}
