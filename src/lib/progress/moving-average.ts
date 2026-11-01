import { addDays, daysBetween, type YMD } from "@/lib/format/au";

/**
 * Weight trend maths (DECISIONS.md D-019). Day-to-day weight is noisy (water, food, salt), so charts show a
 * 7-day moving average over the raw points: for each weigh-in, the mean of the weigh-ins in the trailing
 * 7 calendar days. It needs at least two different days in the window, otherwise there is no average yet.
 */
export interface WeightPoint {
  date: YMD;
  weightKg: number;
}

export interface SmoothedPoint extends WeightPoint {
  /** Trailing 7-day mean, rounded to 0.1 kg, or null until there are 2+ distinct days. */
  average: number | null;
}

const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;

export function movingAverage(points: WeightPoint[], windowDays = 7): SmoothedPoint[] {
  // Same-day duplicates are averaged first so one busy day can't dominate.
  const byDay = new Map<YMD, number[]>();
  for (const p of points) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p.weightKg]);
  const days = [...byDay.entries()]
    .map(([date, values]) => ({ date, weightKg: values.reduce((a, b) => a + b, 0) / values.length }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return days.map((d, i) => {
    const windowStart = addDays(d.date, -(windowDays - 1));
    const inWindow = days.slice(0, i + 1).filter((x) => x.date >= windowStart);
    return {
      date: d.date,
      weightKg: round1(d.weightKg),
      average: inWindow.length >= 2 ? round1(inWindow.reduce((a, b) => a + b.weightKg, 0) / inWindow.length) : null,
    };
  });
}

export interface WeightTrend {
  /** Most recent smoothed value (falls back to the latest raw weight). */
  current: number | null;
  /** Change in the smoothed weight over roughly the last 7 / 14 days; null without enough history. */
  change7: number | null;
  change14: number | null;
}

/** Smoothed value on or before `date` (the latest average we had by then). */
function averageOnOrBefore(series: SmoothedPoint[], date: YMD): number | null {
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].date <= date && series[i].average !== null) return series[i].average;
  }
  return null;
}

export function weightTrend(points: WeightPoint[]): WeightTrend {
  const series = movingAverage(points);
  const latest = series[series.length - 1];
  if (!latest) return { current: null, change7: null, change14: null };
  const current = latest.average ?? latest.weightKg;
  const change = (days: number) => {
    // Only meaningful if we've been tracking for at least that long.
    if (daysBetween(series[0].date, latest.date) < days - 1) return null;
    const earlier = averageOnOrBefore(series, addDays(latest.date, -days));
    const now = latest.average;
    return earlier === null || now === null ? null : round1(now - earlier);
  };
  return { current, change7: change(7), change14: change(14) };
}

/**
 * Has weight stalled? True when we have at least `weeks` weeks of data and the smoothed weight over that span
 * has stayed within `thresholdKg` of where it started. Used for the "plateau" signal.
 */
export function isStalled(points: WeightPoint[], today: YMD, weeks = 3, thresholdKg = 0.4): boolean {
  const series = movingAverage(points).filter((p) => p.average !== null);
  if (series.length < 3) return false;
  const since = addDays(today, -weeks * 7);
  if (series[0].date > addDays(since, 3)) return false; // not tracked for long enough
  const window = series.filter((p) => p.date >= since);
  if (window.length < 3) return false;
  const values = window.map((p) => p.average as number);
  return Math.max(...values) - Math.min(...values) <= thresholdKg;
}
