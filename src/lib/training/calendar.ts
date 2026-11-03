import { addDays, weekdayMon0, type YMD } from "@/lib/format/au";

/** "2026-11" -> "2026-11-01"; anything else (or nothing) falls back to the month of `fallback`. */
export function monthStartOf(param: string | undefined, fallback: YMD): YMD {
  const m = param ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(param) : null;
  return m ? `${m[1]}-${m[2]}-01` : `${fallback.slice(0, 7)}-01`;
}

/** The first of the month `by` months away. */
export function shiftMonth(monthStart: YMD, by: number): YMD {
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 10);
}

/** The cells of a Monday-first month grid: null for the blanks before the 1st and after the last day, a date otherwise. */
export function monthCells(monthStart: YMD): (YMD | null)[] {
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7));
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (YMD | null)[] = [...Array<null>(weekdayMon0(monthStart)).fill(null), ...Array.from({ length }, (_, i) => addDays(monthStart, i))];
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}
