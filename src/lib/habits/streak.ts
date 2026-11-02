import { addDays, weekStart, type YMD } from "@/lib/format/au";
import { evaluateWeeks, type WeekInput, type WeekResult } from "@/lib/stats/consistency";

export type HabitKind = "steps" | "sleep_hours" | "custom_check" | "custom_count" | "water_ml";

export interface HabitDef {
  kind: HabitKind;
  target: number | null;
}

export interface HabitLogPoint {
  date: YMD;
  value: number;
}

/** A tick-box habit is met by any value of 1 or more; the others need to reach their target. */
export function meetsTarget(def: HabitDef, value: number): boolean {
  if (def.kind === "custom_check") return value >= 1;
  if (def.target === null) return value > 0;
  return value >= def.target;
}

/**
 * Habit consistency is WEEKLY, with the same forgiving rules as training (lib/stats/consistency.ts): a week is good when the
 * habit was met on at least 5 of 7 days, one short week in any four is forgiven, and a habit is never shown as "broken".
 * (This replaced a daily streak that reset to zero on any missed day, which punished exactly the people it was meant to
 * encourage, D-121.)
 */
export const HABIT_DAYS_PER_WEEK = 7;

export function habitWeeks(logs: HabitLogPoint[], def: HabitDef, today: YMD, weeks = 12): WeekResult[] {
  const met = new Set<YMD>();
  for (const l of logs) if (meetsTarget(def, l.value)) met.add(l.date);
  const thisWeek = weekStart(today);
  const inputs: WeekInput[] = Array.from({ length: weeks }, (_, k) => {
    const start = addDays(thisWeek, -7 * (weeks - 1 - k));
    let done = 0;
    for (let d = 0; d < 7; d++) if (met.has(addDays(start, d))) done++;
    return { weekStart: start, planned: HABIT_DAYS_PER_WEEK, done };
  });
  return evaluateWeeks(inputs, today);
}

/** Days the habit was met in the last seven, ending today. */
export function daysMetLastSeven(logs: HabitLogPoint[], def: HabitDef, today: YMD): number {
  return completionGrid(logs, def, today, 7).filter((g) => g.met).length;
}

export interface GridDay {
  date: YMD;
  value: number | null;
  met: boolean;
}

/** The last `days` days ending `end`, oldest first, for a week-at-a-glance strip. */
export function completionGrid(logs: HabitLogPoint[], def: HabitDef, end: YMD, days = 7): GridDay[] {
  const byDate = new Map(logs.map((l) => [l.date, l.value]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(end, -(days - 1 - i));
    const value = byDate.get(date) ?? null;
    return { date, value, met: value !== null && meetsTarget(def, value) };
  });
}

/** Fraction of the last `days` days on which the habit was met (0 to 1). */
export function completionRate(logs: HabitLogPoint[], def: HabitDef, end: YMD, days = 7): number {
  const grid = completionGrid(logs, def, end, days);
  return grid.filter((g) => g.met).length / days;
}
