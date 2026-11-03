/**
 * "Your usual training time is coming up": an opt-in, quiet nudge. The usual time is worked out from when the client's own finished
 * workouts began, and only when there is a real pattern. Pure, so every rule is tested. It never mentions a streak or a missed day,
 * is sent at most once a day, never to someone who has already trained, and never at night.
 */
const MIN_SESSIONS = 4;
/** Most of the sessions must start within this many minutes of the middle one, or there is no "usual" time. */
const SPREAD_MIN = 75;
const SHARE = 0.6;
/** How long before the usual time the nudge goes out. */
export const LEAD_MIN = 30;
/** Never nudged before 6am or from 9pm, whatever their usual time. */
export const EARLIEST_HOUR = 6;
export const LATEST_HOUR = 21;

/** Minutes since local midnight for an instant, in a time zone. */
export function localMinutes(instant: Date | string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "numeric", hourCycle: "h23", timeZone }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (get("hour") % 24) * 60 + get("minute");
}

/** The middle start time of their recent workouts, rounded to 5 minutes, or null when they don't keep a regular time. */
export function usualTrainingMinutes(starts: (Date | string)[], timeZone: string): number | null {
  if (starts.length < MIN_SESSIONS) return null;
  const mins = starts.map((s) => localMinutes(s, timeZone)).sort((a, b) => a - b);
  const median = mins.length % 2 ? mins[(mins.length - 1) / 2] : Math.round((mins[mins.length / 2 - 1] + mins[mins.length / 2]) / 2);
  const near = mins.filter((m) => Math.abs(m - median) <= SPREAD_MIN).length;
  if (near / mins.length < SHARE) return null;
  return Math.round(median / 5) * 5;
}

export interface TrainingNudgeInput {
  now: Date;
  timeZone: string;
  usualMinutes: number | null;
  enabled: boolean;
  trainedToday: boolean;
  sentToday: boolean;
}

/** True during the half hour before their usual time, for someone who opted in, has not trained today and has not been nudged today. */
export function shouldNudgeTraining(i: TrainingNudgeInput): boolean {
  if (!i.enabled || i.usualMinutes === null || i.trainedToday || i.sentToday) return false;
  const nowMin = localMinutes(i.now, i.timeZone);
  if (nowMin < EARLIEST_HOUR * 60 || nowMin >= LATEST_HOUR * 60) return false;
  return nowMin >= i.usualMinutes - LEAD_MIN && nowMin < i.usualMinutes;
}

/** "6:30 am", for the settings screen. */
export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
