import { plural } from "@/lib/format/plural";
import { WEEKDAY_NAMES, weekdayMon0 } from "@/lib/format/au";
import { LOG_REASON_LABELS, type LogReason, type LogState } from "./constants";

export interface WeekSummaryInput {
  /** Sessions done so far this week and how many the plan asks for (0 when there is no plan). */
  sessionsDone: number;
  sessionsPlanned: number;
  /** Days this week with food logged, out of the days that have passed (today included). */
  foodDaysLogged: number;
  daysSoFar: number;
  /** The 7-day average weight at the latest weigh-in, if there is one. */
  weightAverageKg: number | null;
  /** The client's own quick logs this week, oldest first. */
  quickLogs: { date: string; training: LogState | null; nutrition: LogState | null; reasons: LogReason[] }[];
}

const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/**
 * The client's own week, in their own words, shown at the top of the check-in so they do not have to remember it. It
 * is a memory aid for the person it describes, so it is specific (which days) and neutral (an off day is a fact, and
 * it is theirs to explain). It never leaves this screen.
 */
export function weekSummaryLines(i: WeekSummaryInput): string[] {
  const lines: string[] = [];
  if (i.sessionsPlanned > 0) lines.push(`Training: ${i.sessionsDone} of ${i.sessionsPlanned} planned sessions so far.`);
  else if (i.sessionsDone > 0) lines.push(`Training: ${i.sessionsDone} ${i.sessionsDone === 1 ? "session" : "sessions"} so far.`);
  if (i.daysSoFar > 0) lines.push(`Food: logged on ${i.foodDaysLogged} of ${i.daysSoFar} ${i.daysSoFar === 1 ? "day" : "days"}.`);
  if (i.weightAverageKg != null) lines.push(`Weight: 7-day average ${i.weightAverageKg.toFixed(1)} kg.`);

  const off = i.quickLogs.filter((q) => q.training === "off" || q.nutrition === "off");
  if (off.length > 0) {
    const days = off.map((q) => WEEKDAY_NAMES[weekdayMon0(q.date)]);
    const reasons = [...new Set(off.flatMap((q) => q.reasons))].map((r) => LOG_REASON_LABELS[r].toLowerCase());
    lines.push(`You marked ${list(days)} as ${off.length === 1 ? "an off day" : "off days"}${reasons.length ? ` (${list(reasons)})` : ""}. There's a question below if you'd like to say what happened.`);
  } else if (i.quickLogs.length > 0) {
    lines.push(`You noted how ${i.quickLogs.length === 1 ? "one day" : `${plural(i.quickLogs.length, "day")}`} went.`);
  }
  return lines;
}
