import { addDays, daysBetween, weekdayMon0, type YMD } from "@/lib/format/au";

/** A client has this many days after the due date to submit before the check-in counts as missed. */
export const GRACE_DAYS = 2;

/** How far back the daily job looks for a due date it may have skipped (e.g. the job did not run on Monday). */
export const CATCH_UP_DAYS = 2;

/**
 * Due dates on `weekday` (0 = Monday) that should exist as check-ins by `today`: the last few days,
 * never before the schedule existed. The unique (client_id, due_on) constraint makes re-running harmless.
 */
export function dueDatesToCreate(weekday: number, today: YMD, notBefore: YMD, lookbackDays: number = CATCH_UP_DAYS): YMD[] {
  const out: YMD[] = [];
  for (let back = lookbackDays; back >= 0; back--) {
    const d = addDays(today, -back);
    if (d < notBefore) continue;
    if (weekdayMon0(d) === weekday) out.push(d);
  }
  return out;
}

/** Past the grace period and still not submitted: the daily job marks it missed. */
export function isOverdue(dueOn: YMD, today: YMD, grace: number = GRACE_DAYS): boolean {
  return daysBetween(dueOn, today) > grace;
}

/** One reminder, the day after it falls due. */
export function needsReminder(dueOn: YMD, today: YMD): boolean {
  return daysBetween(dueOn, today) === 1;
}

/** The next time a weekly check-in falls due on or after `from`. */
export function nextDueOn(weekday: number, from: YMD): YMD {
  const diff = (weekday - weekdayMon0(from) + 7) % 7;
  return addDays(from, diff);
}
