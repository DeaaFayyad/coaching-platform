/**
 * The few reactions a coach (or a client, in reply) can leave on a finished workout or one of its personal bests, and how they are
 * counted. Fixed on purpose: a small set of warm ones, no "dislike", and a count is shown as who has reacted, never as a score.
 */
export const REACTIONS = [
  { key: "thumbs_up", label: "Good work", emoji: "👍" },
  { key: "fire", label: "On fire", emoji: "🔥" },
  { key: "strong", label: "Strong", emoji: "💪" },
  { key: "clap", label: "Well done", emoji: "👏" },
] as const;
export type ReactionKey = (typeof REACTIONS)[number]["key"];
export const REACTION_KEYS = REACTIONS.map((r) => r.key) as [ReactionKey, ...ReactionKey[]];

export interface ReactionRow {
  reaction: string;
  recordId: string | null;
  mine: boolean;
}

export interface ReactionCount {
  key: ReactionKey;
  label: string;
  emoji: string;
  count: number;
  mine: boolean;
}

/** All four reactions with how many people have used each, for the whole workout (`recordId` null) or for one record. */
export function countReactions(rows: ReactionRow[], recordId: string | null = null): ReactionCount[] {
  const here = rows.filter((r) => r.recordId === recordId);
  return REACTIONS.map((r) => {
    const mine = here.filter((x) => x.reaction === r.key);
    return { ...r, count: mine.length, mine: mine.some((x) => x.mine) };
  });
}
