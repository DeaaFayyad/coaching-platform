import { localDate, type YMD } from "@/lib/format/au";

/** Minutes since local midnight for an instant in a timezone. */
export function localMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Should this client get the evening nudge on this run? The job runs hourly, so the window is the hour that starts at
 * their chosen time: exactly one run falls in it. It never fires for someone who already logged today, nor twice in a
 * day, and says nothing about a streak or a missed day (the wording is in notify.quickLogNudge).
 */
export function shouldNudge(i: { now: Date; timeZone: string; preferredTime: string; enabled: boolean; loggedToday: boolean; nudgedToday: boolean }): boolean {
  if (!i.enabled || i.loggedToday || i.nudgedToday) return false;
  const start = toMinutes(i.preferredTime);
  const nowMin = localMinutes(i.now, i.timeZone);
  return nowMin >= start && nowMin < start + 60;
}

/** Was this notification created on `today` as the client sees it? */
export const sentToday = (createdAt: string, timeZone: string, today: YMD): boolean => localDate(createdAt, timeZone) === today;
