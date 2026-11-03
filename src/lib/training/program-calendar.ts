import type { ProgramTree, TreeDay, TreeWeek } from "./tree";

/**
 * The training calendar's rules, with no screen in them: which weekday each day of a program week falls on, how much of each muscle
 * a week trains, and moving a day within a week or to another week. Pure and tested.
 */
export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** The twelve broad muscle groups an exercise belongs to (the same ones the library uses). */
export const HEAT_GROUPS = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "full_body"] as const;
export type HeatGroup = (typeof HEAT_GROUPS)[number];

export interface WeekLayout {
  /** True when the ticked weekdays match the number of days: each day sits on its own weekday. */
  scheduled: boolean;
  /** Monday to Sunday: the day on each weekday (when scheduled), else all null. */
  slots: (TreeDay | null)[];
  /** The days in order, for a week that is not tied to weekdays ("train in any order"). */
  flexible: TreeDay[];
}

export function weekLayout(week: TreeWeek, weekdays: number[]): WeekLayout {
  const sorted = [...new Set(weekdays)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  const scheduled = sorted.length > 0 && sorted.length === week.days.length;
  const slots: (TreeDay | null)[] = Array<TreeDay | null>(7).fill(null);
  if (scheduled) sorted.forEach((weekday, i) => (slots[weekday] = week.days[i]));
  return { scheduled, slots, flexible: scheduled ? [] : week.days };
}

export interface DayStats {
  exercises: number;
  sets: number;
  /** The groups it trains most, by sets, biggest first (at most three). */
  groups: string[];
}

export function dayStats(day: TreeDay, groupOf: (exerciseId: string) => string | undefined): DayStats {
  const by = new Map<string, number>();
  let sets = 0;
  for (const e of day.exercises) {
    sets += e.sets;
    const g = groupOf(e.exercise_id);
    if (g) by.set(g, (by.get(g) ?? 0) + e.sets);
  }
  return { exercises: day.exercises.length, sets, groups: [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([g]) => g) };
}

/** Sets per muscle group across one week (every group listed, 0 when untrained). */
export function muscleCoverage(week: TreeWeek, groupOf: (exerciseId: string) => string | undefined): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(HEAT_GROUPS.map((g) => [g, 0]));
  for (const day of week.days) for (const e of day.exercises) {
    const g = groupOf(e.exercise_id);
    if (g) out[g] = (out[g] ?? 0) + e.sets;
  }
  return out;
}

/** 0 (none) to 4: a shade for a number of sets. A picture of where the work is, never a verdict. */
export const heatLevel = (sets: number): 0 | 1 | 2 | 3 | 4 => (sets <= 0 ? 0 : sets <= 4 ? 1 : sets <= 9 ? 2 : sets <= 14 ? 3 : 4);

/** The week indexes to show in a window of 1, 2 or 4 weeks starting at `start` (clamped so the window stays inside the program). */
export function visibleWeeks(total: number, start: number, size: number): number[] {
  if (total <= 0) return [];
  const span = Math.min(size, total);
  const first = Math.max(0, Math.min(start, total - span));
  return Array.from({ length: span }, (_, i) => first + i);
}

export interface DayRef {
  week: number;
  day: number;
}

/**
 * Move a day to a place in a week (within its own week, or into another one). The tree is copied, never changed. `index` is where it
 * should sit among the target week's days once it has been taken out of where it was. A drop that changes nothing returns the same tree.
 */
export function moveDay(tree: ProgramTree, from: DayRef, to: { week: number; index: number }, maxDays = 14): ProgramTree {
  const source = tree.weeks[from.week];
  const target = tree.weeks[to.week];
  if (!source || !target || !source.days[from.day]) return tree;
  if (from.week !== to.week && target.days.length >= maxDays) return tree;
  const index = Math.max(0, Math.min(to.index, from.week === to.week ? source.days.length - 1 : target.days.length));
  if (from.week === to.week && index === from.day) return tree;
  const copy = structuredClone(tree);
  const [day] = copy.weeks[from.week].days.splice(from.day, 1);
  copy.weeks[to.week].days.splice(index, 0, day);
  return copy;
}
