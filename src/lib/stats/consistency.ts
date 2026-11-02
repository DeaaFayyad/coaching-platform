import { addDays, daysBetween, weekStart, type YMD } from "@/lib/format/au";

/**
 * Weekly consistency with rules built to be forgiving (D-121). Nothing here counts days in a row, and nothing here has a
 * notion of a streak being "broken" or "lost": a streak is a number of recent good weeks, and a rough patch just means the
 * number is lower, with a "welcome back" instead of a scoreboard.
 *
 *  - A week is a HIT at 75% of its planned sessions (rounded down, at least 1): 3 of 4 counts.
 *  - One week in any rolling four that falls short is FORGIVEN (the grace). It keeps the chain going without adding to it.
 *  - A short week is REPAIRED if make-up sessions the next week, beyond that week's own plan, cover the shortfall.
 *  - The week in progress never counts against anyone; it only adds if it is already a hit.
 *  - A week with nothing planned (a deload, holiday, no program) is neutral.
 */
export const CONSISTENCY = { hitFraction: 0.75, graceWindowWeeks: 4 } as const;

export interface WeekInput {
  weekStart: YMD;
  planned: number;
  done: number;
}

export type WeekState = "hit" | "repaired" | "forgiven" | "short" | "rest" | "current_hit" | "current";

export interface WeekResult extends WeekInput {
  needed: number;
  /** Sessions in the next week beyond that week's own plan. */
  makeup: number;
  state: WeekState;
}

export const neededFor = (planned: number): number => (planned <= 0 ? 0 : Math.max(1, Math.floor(planned * CONSISTENCY.hitFraction)));

const weeksBetween = (a: YMD, b: YMD) => Math.round(daysBetween(a, b) / 7);

export function evaluateWeeks(weeks: WeekInput[], today: YMD): WeekResult[] {
  const thisWeek = weekStart(today);
  const sorted = [...weeks].filter((w) => w.weekStart <= thisWeek).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const out: WeekResult[] = [];
  let lastGrace: YMD | null = null;

  sorted.forEach((w, i) => {
    const needed = neededFor(w.planned);
    const next = sorted[i + 1];
    const makeup = next && next.weekStart === addDays(w.weekStart, 7) ? Math.max(0, next.done - next.planned) : 0;
    let state: WeekState;
    if (w.planned <= 0) state = "rest";
    else if (w.weekStart === thisWeek) state = w.done >= needed ? "current_hit" : "current";
    else if (w.done >= needed) state = "hit";
    else if (w.done + makeup >= needed) state = "repaired";
    else if (lastGrace === null || weeksBetween(lastGrace, w.weekStart) >= CONSISTENCY.graceWindowWeeks) {
      state = "forgiven";
      lastGrace = w.weekStart;
    } else state = "short";
    out.push({ ...w, needed, makeup, state });
  });
  return out;
}

export interface Streak {
  /** Good weeks in a row, most recent first. The week in progress counts only if it is already a hit. */
  weeks: number;
  /** The longest run so far. Only ever shown as an achievement. */
  best: number;
  /** Whether a flex week is still available (none used in the last four weeks). */
  flexAvailable: boolean;
}

const adds = (s: WeekState) => s === "hit" || s === "repaired" || s === "current_hit";
const breaks = (s: WeekState) => s === "short";

export function streakFrom(results: WeekResult[]): Streak {
  let weeks = 0;
  for (let i = results.length - 1; i >= 0; i--) {
    const s = results[i].state;
    if (breaks(s)) break;
    if (adds(s)) weeks++;
  }
  let best = 0;
  let run = 0;
  for (const r of results) {
    if (breaks(r.state)) run = 0;
    else if (adds(r.state)) best = Math.max(best, ++run);
  }
  const latest = results[results.length - 1];
  const lastForgiven = [...results].reverse().find((r) => r.state === "forgiven");
  const flexAvailable = !latest || !lastForgiven || weeksBetween(lastForgiven.weekStart, latest.weekStart) >= CONSISTENCY.graceWindowWeeks;
  return { weeks, best: Math.max(best, weeks), flexAvailable };
}

/** The first date each streak length (in weeks) was reached, for awarding milestones with the right date. */
export function streakReachedOn(results: WeekResult[]): Map<number, YMD> {
  const out = new Map<number, YMD>();
  let run = 0;
  for (const r of results) {
    if (breaks(r.state)) run = 0;
    else if (adds(r.state)) {
      run++;
      if (!out.has(run)) out.set(run, addDays(r.weekStart, 6));
    }
  }
  return out;
}

/**
 * Plain-language lapse state, for the tone of the screen. Never a counter: "lapsed" only changes the greeting to
 * "welcome back" and hides nothing the client has earned.
 */
export type Activity = "new" | "active" | "lapsed";
export const LAPSE_AFTER_DAYS = 10;

export function activityState(sessionDates: YMD[], today: YMD): Activity {
  if (sessionDates.length === 0) return "new";
  const latest = [...sessionDates].sort().pop() as YMD;
  return daysBetween(latest, today) >= LAPSE_AFTER_DAYS ? "lapsed" : "active";
}

/** A return after a gap of at least two weeks, celebrated on the day of the session. */
export const COMEBACK_GAP_DAYS = 14;

export function comebacks(sessionDates: YMD[]): { on: YMD; gapDays: number }[] {
  const days = [...new Set(sessionDates)].sort();
  const out: { on: YMD; gapDays: number }[] = [];
  for (let i = 1; i < days.length; i++) {
    const gap = daysBetween(days[i - 1], days[i]);
    if (gap >= COMEBACK_GAP_DAYS) out.push({ on: days[i], gapDays: gap });
  }
  return out;
}
