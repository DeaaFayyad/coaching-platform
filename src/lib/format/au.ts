import { plural } from "@/lib/format/plural";
/**
 * Australian conventions: Australia/Sydney by default, DD/MM/YYYY, weeks start Monday,
 * metric units, AUD. All "which calendar day is it for this person" logic goes through here
 * so timezone and daylight-saving edge cases live in one tested place.
 *
 * A "YMD" is a plain calendar date string ("2026-10-04") with no timezone attached.
 */
export const DEFAULT_TIMEZONE = "Australia/Sydney";
export const LOCALE = "en-AU";

export type YMD = string;

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isYmd(value: string): boolean {
  const m = YMD_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function utcMs(ymd: YMD): number {
  const m = YMD_RE.exec(ymd);
  if (!m) throw new RangeError(`Invalid YMD: ${ymd}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toYmd(ms: number): YMD {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Calendar date of an instant as seen in `timeZone`. */
export function localDate(instant: Date | string | number = new Date(), timeZone: string = DEFAULT_TIMEZONE): YMD {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayIn(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): YMD {
  return localDate(now, timeZone);
}

export function addDays(ymd: YMD, days: number): YMD {
  return toYmd(utcMs(ymd) + days * 86_400_000);
}

/** Whole calendar days from `a` to `b` (positive when b is later). */
export function daysBetween(a: YMD, b: YMD): number {
  return Math.round((utcMs(b) - utcMs(a)) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayMon0(ymd: YMD): number {
  return (new Date(utcMs(ymd)).getUTCDay() + 6) % 7;
}

export function weekStart(ymd: YMD): YMD {
  return addDays(ymd, -weekdayMon0(ymd));
}

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** "04/10/2026" */
export function formatDMY(ymd: YMD | null | undefined): string {
  if (!ymd) return "–";
  const m = YMD_RE.exec(ymd);
  if (!m) return "–";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** "Tue 27/10" (or "Tuesday 27/10" when `long`): a day within the current stretch, where the year is obvious. */
export function formatWeekdayDM(ymd: YMD | null | undefined, long = false): string {
  if (!ymd) return "–";
  const m = YMD_RE.exec(ymd);
  if (!m) return "–";
  const name = WEEKDAY_NAMES[weekdayMon0(ymd)];
  return `${long ? name : name.slice(0, 3)} ${m[3]}/${m[2]}`;
}

/** "04/10/2026 9:05 am" in the given timezone. */
export function formatDateTime(instant: Date | string | number | null | undefined, timeZone: string = DEFAULT_TIMEZONE): string {
  if (instant === null || instant === undefined) return "–";
  const parts = new Intl.DateTimeFormat(LOCALE, {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}

const number = (digits: number) =>
  new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 0, maximumFractionDigits: digits });

export const formatKg = (v: number | null | undefined, digits = 1) => (v == null ? "–" : `${number(digits).format(v)} kg`);
export const formatCm = (v: number | null | undefined, digits = 1) => (v == null ? "–" : `${number(digits).format(v)} cm`);
export const formatGrams = (v: number | null | undefined, digits = 0) => (v == null ? "–" : `${number(digits).format(v)} g`);
export const formatMl = (v: number | null | undefined) => (v == null ? "–" : `${number(0).format(v)} mL`);
export const formatKcal = (v: number | null | undefined) => (v == null ? "–" : `${number(0).format(v)} kcal`);

/** AUD from integer cents. */
export function formatAud(cents: number): string {
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency: "AUD" }).format(cents / 100);
}

/** Relative day label for lists: "Today", "Yesterday", "3 days ago", else DD/MM/YYYY. */
export function relativeDayLabel(ymd: YMD, today: YMD): string {
  const diff = daysBetween(ymd, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff > 1 && diff < 14) return `${plural(diff, "day")} ago`;
  if (diff === -1) return "Tomorrow";
  return formatDMY(ymd);
}

/**
 * "12/10/2026" for an old date, "19/10/2026 · 8 days ago" for a recent one: the relative part only when it says something
 * the date doesn't, so a date is never written twice in a row.
 */
export function dateWithRelative(ymd: YMD, today: YMD): string {
  const rel = relativeDayLabel(ymd, today);
  const dmy = formatDMY(ymd);
  return rel === dmy ? dmy : `${dmy} \u00b7 ${rel.toLowerCase()}`;
}

/** Timezones offered in profile settings. The value is an IANA name; the default is Australia/Sydney. */
export const TIMEZONE_OPTIONS = [
  { value: "Australia/Sydney", label: "Sydney / Canberra (AEST/AEDT)" },
  { value: "Australia/Melbourne", label: "Melbourne (AEST/AEDT)" },
  { value: "Australia/Hobart", label: "Hobart (AEST/AEDT)" },
  { value: "Australia/Brisbane", label: "Brisbane (AEST, no daylight saving)" },
  { value: "Australia/Adelaide", label: "Adelaide (ACST/ACDT)" },
  { value: "Australia/Darwin", label: "Darwin (ACST)" },
  { value: "Australia/Perth", label: "Perth (AWST)" },
  { value: "Pacific/Auckland", label: "Auckland (NZST/NZDT)" },
] as const;
