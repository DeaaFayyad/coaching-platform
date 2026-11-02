import { addDays, weekStart, type YMD } from "@/lib/format/au";
import { dayAdherence, isLoggedDay } from "@/lib/nutrition/adherence";
import { resolveDayType, targetsFor, type TargetRow } from "@/lib/nutrition/day-type";

export interface DayTotalsRow {
  log_date: string;
  entry_count: number;
  kcal: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
}

export interface FoodWeek {
  weekStart: YMD;
  daysLogged: number;
  /** Average of the logged days' adherence scores, or null if there were none (or no targets). Shown positively, never as a shortfall. */
  adherencePct: number | null;
}

/** Days of food logged, and how closely, for each of the last `weeks` weeks (the current week counts days up to today). */
export function foodWeeksFrom(i: { totals: DayTotalsRow[]; targetRows: TargetRow[]; programWeekdays: number[]; sessionDates: YMD[]; today: YMD; weeks: number }): FoodWeek[] {
  const byDate = new Map(i.totals.map((t) => [t.log_date, t]));
  const trained = new Set(i.sessionDates);
  const availableTypes = [...new Set(i.targetRows.map((r) => r.dayType))];
  const thisWeek = weekStart(i.today);
  return Array.from({ length: i.weeks }, (_, k) => {
    const start = addDays(thisWeek, -7 * (i.weeks - 1 - k));
    let daysLogged = 0;
    const scores: number[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, d);
      if (date > i.today) break;
      const t = byDate.get(date);
      if (!t) continue;
      const total = { kcal: Number(t.kcal), proteinG: Number(t.protein_g), carbsG: Number(t.carbs_g), fatG: Number(t.fat_g), fibreG: null, sugarG: null, sodiumMg: null };
      if (!isLoggedDay({ entryCount: t.entry_count, total })) continue;
      daysLogged++;
      const dayType = resolveDayType({ override: null, scheduledWeekdays: i.programWeekdays, date, hasSession: trained.has(date), availableTypes: availableTypes.length ? availableTypes : ["training", "rest"] });
      const targets = targetsFor(i.targetRows, dayType, date);
      if (targets) scores.push(dayAdherence(total, targets).score);
    }
    return { weekStart: start, daysLogged, adherencePct: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null };
  });
}
