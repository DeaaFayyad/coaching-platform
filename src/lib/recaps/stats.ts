import { plural } from "@/lib/format/plural";
import { addDays, daysBetween, type YMD } from "@/lib/format/au";
import { movingAverage } from "@/lib/progress/moving-average";
import type { HubComputed, HubRaw } from "@/lib/stats/assemble";

/**
 * A recap is a short, shareable look back at a month, at day 30, 60 and 90 and then every month (D-138). Every number in
 * it is worked out here, in code, from the client's own data; the coach can reword the caption but never the numbers, and
 * the database refuses a change to them. It compares a person only to their own earlier self.
 */
export interface RecapStats {
  dayNumber: number;
  periodStart: YMD;
  periodEnd: YMD;
  sessions: number;
  kgLifted: number;
  /** Never-reset totals as at the end of the period. */
  totalSessions: number;
  totalKgLifted: number;
  weeksWithCoach: number;
  checkIns: number;
  lift: { name: string; thenKg: number; nowKg: number; deltaKg: number } | null;
  prs: { name: string; on: YMD }[];
  milestones: string[];
  goodWeeks: number;
  weeksInPeriod: number;
  /** Stored for the coach; shown on a card only if the client chooses to include it (off by default). */
  weight: { thenKg: number; nowKg: number; deltaKg: number } | null;
  /** The client has photos from two different days, so the card could offer a before and after. */
  hasPhotos: boolean;
}

/** Days in a recap period (a month). */
export const RECAP_DAYS = 30;
/** A recap is still made for up to this many days after its day, so a missed run of the job never loses one. */
export const GRACE_DAYS = 13;

/**
 * Which recap is due for a client who started on `startDate`, as at `today`: the latest multiple of 30 days they have completed
 * within the last two weeks, or null. It matches the hub's checkpoints (the "Day 30" checkpoint is thirty days after the start
 * date), so the journey and the recap always agree.
 */
export function dueRecapDay(startDate: YMD, today: YMD): number | null {
  const days = daysBetween(startDate, today);
  if (days < RECAP_DAYS) return null;
  const n = Math.floor(days / RECAP_DAYS) * RECAP_DAYS;
  return days - n <= GRACE_DAYS ? n : null;
}

export function recapPeriod(startDate: YMD, dayNumber: number): { periodStart: YMD; periodEnd: YMD } {
  return { periodStart: addDays(startDate, dayNumber - RECAP_DAYS), periodEnd: addDays(startDate, dayNumber - 1) };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const inside = (d: YMD, a: YMD, b: YMD) => d >= a && d <= b;

/** The numbers of one recap period. Pure: give it the hub's raw inputs and what the hub computed for this period. */
export function recapStatsFrom(p: { raw: HubRaw; computed: HubComputed; dayNumber: number; milestones: { title: string; achievedOn: YMD }[] }): RecapStats {
  const { raw, computed, dayNumber } = p;
  const { periodStart, periodEnd } = recapPeriod(raw.startDate, dayNumber);
  const sessions = raw.training.sessions.filter((s) => inside(s.date, periodStart, periodEnd));
  const weeks = computed.weeks.filter((w) => inside(w.weekStart, periodStart, periodEnd) && w.state !== "rest" && w.state !== "current" && w.state !== "current_hit");
  const good = weeks.filter((w) => w.state === "hit" || w.state === "repaired" || w.state === "forgiven");

  const averaged = movingAverage(raw.weights.filter((w) => inside(w.date, periodStart, periodEnd))).filter((w) => w.average !== null);
  const weight = averaged.length >= 2 ? { thenKg: r1(averaged[0].average as number), nowKg: r1(averaged[averaged.length - 1].average as number), deltaKg: r1((averaged[averaged.length - 1].average as number) - (averaged[0].average as number)) } : null;

  const lift = computed.thenNow.lift;
  return {
    dayNumber,
    periodStart,
    periodEnd,
    sessions: sessions.length,
    kgLifted: Math.round(sessions.reduce((n, s) => n + s.kg, 0)),
    totalSessions: computed.counters.totalSessions,
    totalKgLifted: computed.counters.totalKgLifted,
    weeksWithCoach: computed.counters.weeksWithCoach,
    checkIns: computed.counters.totalCheckIns,
    lift: lift && lift.delta > 0 ? { name: lift.name, thenKg: lift.then, nowKg: lift.now, deltaKg: lift.delta } : null,
    prs: computed.prs.filter((r) => inside(r.achievedOn, periodStart, periodEnd)).slice(0, 3).map((r) => ({ name: r.exerciseName, on: r.achievedOn })),
    milestones: p.milestones.filter((m) => inside(m.achievedOn, periodStart, periodEnd)).slice(0, 4).map((m) => m.title),
    goodWeeks: good.length,
    weeksInPeriod: weeks.length,
    weight,
    hasPhotos: computed.thenNow.photos !== null,
  };
}

/** Is there anything to celebrate? A recap for a month with no training in it would be a reminder of what they didn't do. */
export const worthMaking = (s: RecapStats): boolean => s.sessions > 0;

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

/** A warm, specific starting caption, in the coach's hands to change. Never mentions weight, a streak, or anything missed. */
export function defaultCaption(s: RecapStats, coachFirstName: string): string {
  const bits = [`${s.sessions} ${s.sessions === 1 ? "workout" : "workouts"}`, `${nf.format(s.kgLifted)} kg lifted`];
  const strength = s.lift ? `, and your ${s.lift.name.replace(/,? estimated.*$/i, "").toLowerCase()} is up ${s.lift.deltaKg} kg` : "";
  const close = s.goodWeeks >= 2 ? "Showing up week after week." : "Every session counts.";
  const text = `${plural(s.dayNumber, "day")} in with ${coachFirstName}: ${bits.join(" and ")}${strength}. ${close}`;
  return text.length <= 400 ? text : `${text.slice(0, 397)}...`;
}
