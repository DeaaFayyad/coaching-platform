import { addDays, type YMD } from "@/lib/format/au";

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

function metDays(logs: HabitLogPoint[], def: HabitDef): Set<YMD> {
  const met = new Set<YMD>();
  for (const l of logs) if (meetsTarget(def, l.value)) met.add(l.date);
  return met;
}

/**
 * Consecutive days the habit has been met, counting back from today. Today is "still to do", so if it isn't
 * met yet the streak counts back from yesterday instead of dropping to zero. A day with no log breaks it.
 */
export function currentStreak(logs: HabitLogPoint[], def: HabitDef, today: YMD): number {
  const met = metDays(logs, def);
  let cursor = met.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (met.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function longestStreak(logs: HabitLogPoint[], def: HabitDef): number {
  const days = [...metDays(logs, def)].sort();
  let best = 0;
  let run = 0;
  let prev: YMD | null = null;
  for (const d of days) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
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
