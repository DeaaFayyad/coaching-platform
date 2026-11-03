import type { SafetyCategory } from "@/lib/safety/screen";

export interface ReviewGroup {
  clientId: string;
  clientName: string;
  /** How many of this client's submitted check-ins are waiting for review. */
  count: number;
  /** The newest one, which is where the link goes. */
  newestId: string;
  /** The most serious open flag across all of them, if any. */
  flag: SafetyCategory | null;
}

const SEVERITY: SafetyCategory[] = ["self_harm", "disordered_eating", "other", "injury"];

/** One row per client with a count, newest check-in first. The dashboard used to list each check-in, so one client could appear twice. */
export function groupToReview(items: { id: string; clientId: string; clientName: string; submittedAt: string | null; flags: SafetyCategory[] }[]): ReviewGroup[] {
  const by = new Map<string, ReviewGroup & { at: string }>();
  for (const i of items) {
    const at = i.submittedAt ?? "";
    const g = by.get(i.clientId) ?? { clientId: i.clientId, clientName: i.clientName, count: 0, newestId: i.id, flag: null, at: "" };
    g.count += 1;
    if (at >= g.at) {
      g.at = at;
      g.newestId = i.id;
    }
    for (const f of i.flags) if (g.flag === null || SEVERITY.indexOf(f) < SEVERITY.indexOf(g.flag)) g.flag = f;
    by.set(i.clientId, g);
  }
  return [...by.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.clientName.localeCompare(b.clientName))).map((g) => ({ clientId: g.clientId, clientName: g.clientName, count: g.count, newestId: g.newestId, flag: g.flag }));
}
