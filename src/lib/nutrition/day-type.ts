import { weekdayMon0, type YMD } from "@/lib/format/au";
import type { DayType, Targets } from "./types";

/**
 * Which targets apply on a given day (DECISIONS.md D-015):
 *  1. the client's own override for that date, else
 *  2. the date's weekday is a scheduled training day in their active program, else
 *  3. they logged a workout that day -> training; otherwise rest.
 * If the coach only set one kind of target, it applies to every day.
 */
export function resolveDayType(input: {
  override: DayType | null;
  /** Active program's schedule_weekdays (0 = Monday). */
  scheduledWeekdays: number[];
  date: YMD;
  hasSession: boolean;
  availableTypes: DayType[];
}): DayType {
  if (input.availableTypes.length === 1) return input.availableTypes[0];
  if (input.override) return input.override;
  if (input.scheduledWeekdays.includes(weekdayMon0(input.date))) return "training";
  return input.hasSession ? "training" : "rest";
}

export interface TargetRow extends Targets {
  dayType: DayType;
  effectiveFrom: YMD;
  fibreG: number | null;
  waterMl: number | null;
}

/**
 * The target row in force on `date` for a day type: the newest row for that type whose effective date has
 * arrived, falling back to the other type's row if this type has none yet.
 */
export function targetsFor(rows: TargetRow[], dayType: DayType, date: YMD): TargetRow | null {
  const inForce = rows.filter((r) => r.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return inForce.find((r) => r.dayType === dayType) ?? inForce[0] ?? null;
}
