import type { YMD } from "@/lib/format/au";

export interface MissedGroup {
  clientId: string;
  clientName: string;
  /** Distinct due dates, newest first. */
  dates: YMD[];
}

/**
 * One row per client, however many check-ins they missed. The coach's dashboard used to list each missed check-in as its own
 * row, so one quiet client appeared two or three times, with the date written two different ways.
 */
export function groupMissed(items: { clientId: string; clientName: string; dueOn: YMD }[]): MissedGroup[] {
  const by = new Map<string, MissedGroup>();
  for (const i of items) {
    const g = by.get(i.clientId) ?? { clientId: i.clientId, clientName: i.clientName, dates: [] };
    if (!g.dates.includes(i.dueOn)) g.dates.push(i.dueOn);
    by.set(i.clientId, g);
  }
  return [...by.values()]
    .map((g) => ({ ...g, dates: [...g.dates].sort().reverse() }))
    .sort((a, b) => (a.dates[0] < b.dates[0] ? 1 : a.dates[0] > b.dates[0] ? -1 : a.clientName.localeCompare(b.clientName)));
}
