import { plural } from "@/lib/format/plural";
import { daysBetween, type YMD } from "@/lib/format/au";
import type { RiskLevel } from "@/lib/risk/config";

/**
 * The coach's client table, one row per client: a small weight trend, how much of this week's training is done, when they last
 * opened the app, and the risk level. Pure, so what each number means is tested. Nothing here is a verdict: a trend going down or
 * up is only a shape, and "last active" never says how long it has been in a scolding way.
 */
export interface TableInput {
  clients: { id: string }[];
  /** Weigh-ins in the last few weeks. */
  weights: { clientId: string; on: YMD; kg: number }[];
  /** Workouts finished this week, per client. */
  doneThisWeek: Map<string, number>;
  /** Training days per week in their active program, per client (missing when there is no program or no weekdays ticked). */
  plannedPerWeek: Map<string, number>;
  /** When each client last opened the app. */
  lastActiveAt: Map<string, string>;
  risks: Map<string, { level: RiskLevel; score: number }>;
  today: YMD;
  timeZone: string;
}

export interface TableRow {
  clientId: string;
  /** Up to 14 weigh-ins, oldest first, for the little line. */
  spark: number[];
  /** Latest weigh-in minus the first in the window, in kg; null with fewer than two weigh-ins. */
  deltaKg: number | null;
  done: number;
  planned: number | null;
  /** 0 to 100, or null when nothing is planned. Going past the plan reads as 100, never as more. */
  adherencePct: number | null;
  /** Whole days since they last opened the app; null if never. */
  lastActiveDays: number | null;
  risk: { level: RiskLevel; score: number } | null;
}

const SPARK_POINTS = 14;

export function buildClientTable(input: TableInput, localDay: (instant: string, timeZone: string) => YMD): TableRow[] {
  const byClient = new Map<string, { on: YMD; kg: number }[]>();
  for (const w of input.weights) byClient.set(w.clientId, [...(byClient.get(w.clientId) ?? []), { on: w.on, kg: w.kg }]);

  return input.clients.map(({ id }) => {
    const series = (byClient.get(id) ?? []).sort((a, b) => a.on.localeCompare(b.on)).slice(-SPARK_POINTS);
    const done = input.doneThisWeek.get(id) ?? 0;
    const planned = input.plannedPerWeek.get(id) ?? null;
    const last = input.lastActiveAt.get(id);
    return {
      clientId: id,
      spark: series.map((s) => s.kg),
      deltaKg: series.length >= 2 ? Math.round((series[series.length - 1].kg - series[0].kg) * 10) / 10 : null,
      done,
      planned: planned !== null && planned > 0 ? planned : null,
      adherencePct: planned !== null && planned > 0 ? Math.min(100, Math.round((done / planned) * 100)) : null,
      lastActiveDays: last ? Math.max(0, daysBetween(localDay(last, input.timeZone), input.today)) : null,
      risk: input.risks.get(id) ?? null,
    };
  });
}

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", or "Not yet". Plain, never a reproach. */
export function lastActiveLabel(days: number | null): string {
  if (days === null) return "Not yet";
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${plural(days, "day")} ago`;
  return `${plural(Math.floor(days / 7), "week")} ago`;
}
