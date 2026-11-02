import { addDays, weekStart, type YMD } from "@/lib/format/au";

export interface HeatCell {
  date: YMD;
  count: number;
  /** 0 nothing, 1 one session, 2 two or more. Shown with the number as well as a shade, never colour alone. */
  level: 0 | 1 | 2;
  future: boolean;
}

/** `weeks` columns (oldest first) of seven days, Monday to Sunday, ending with the current week. */
export function heatmap(sessionDates: YMD[], today: YMD, weeks = 12): HeatCell[][] {
  const counts = new Map<YMD, number>();
  for (const d of sessionDates) counts.set(d, (counts.get(d) ?? 0) + 1);
  const firstMonday = addDays(weekStart(today), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(firstMonday, w * 7 + d);
      const count = counts.get(date) ?? 0;
      return { date, count, level: (count >= 2 ? 2 : count === 1 ? 1 : 0) as 0 | 1 | 2, future: date > today };
    }),
  );
}
