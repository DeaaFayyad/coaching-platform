/**
 * Several new records on one lift read as one thing. A PR milestone is stored per exercise per day (key
 * "pr:<exercise id>:<date>"), so a good fortnight on the bench is several rows with the same title. Wherever milestones are
 * listed, those become one entry: the latest, how many there were, and every key it stands for (so marking it seen or
 * celebrated covers them all).
 */
const PR_KEY = /^pr:(.+):\d{4}-\d{2}-\d{2}$/;

/** The exercise a PR milestone is about; null for any other milestone. */
export const prExerciseOf = (key: string): string | null => PR_KEY.exec(key)?.[1] ?? null;

export type Merged<T> = T & { keys: string[]; count: number };

/**
 * Merges PR milestones on the same exercise (and the same `scope`, e.g. the same client on a coach's list). Everything else
 * passes through. The order of the list is kept: a merged entry sits where the first of its group was.
 */
export function mergePrMilestones<T extends { key: string; achievedOn: string }>(items: T[], scope: (item: T) => string = () => ""): Merged<T>[] {
  const out: Merged<T>[] = [];
  const at = new Map<string, number>();
  for (const item of items) {
    const exercise = prExerciseOf(item.key);
    const group = exercise === null ? null : `${scope(item)}|${exercise}`;
    const index = group === null ? undefined : at.get(group);
    if (index === undefined) {
      if (group !== null) at.set(group, out.length);
      out.push({ ...item, keys: [item.key], count: 1 });
      continue;
    }
    const kept = out[index];
    const latest = item.achievedOn > kept.achievedOn ? item : kept;
    out[index] = { ...latest, keys: [...kept.keys, item.key], count: kept.count + 1 };
  }
  return out;
}

/** "New PR: Barbell Bench Press (2 times)": the title, saying how many it stands for when it is more than one. */
export const countedTitle = (title: string, count: number): string => (count > 1 ? `${title} (${count} times)` : title);

/** The same for bare titles, where all that is stored is the wording (a recap's list). */
export function countTitles(titles: string[]): string[] {
  const counts = new Map<string, number>();
  for (const t of titles) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([title, count]) => countedTitle(title, count));
}
