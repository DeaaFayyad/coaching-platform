import { addDays, type YMD } from "@/lib/format/au";
import { movingAverage, type WeightPoint } from "@/lib/progress/moving-average";
import type { LiftPoint } from "./strength";

/**
 * Then vs Now: day one against today, side by side (D-123). The client's own past is the only comparison. Weight is a
 * supporting row (smoothed, never a daily number), and every row is a neutral "then → now" with a signed change, never
 * judged good or bad.
 */
export type RangeKey = "since_start" | "12w" | "4w" | "custom";

export function rangeStart(range: RangeKey, today: YMD, startDate: YMD, custom?: YMD): YMD {
  const from = range === "12w" ? addDays(today, -84) : range === "4w" ? addDays(today, -28) : range === "custom" && custom ? custom : startDate;
  return from < startDate ? startDate : from;
}

export interface PhotoRef {
  id: string;
  takenOn: YMD;
  pose: string;
}

export interface ThenNowRow {
  key: string;
  label: string;
  unit: string;
  then: number;
  now: number;
  delta: number;
}

export interface ThenNow {
  from: YMD;
  to: YMD;
  lift: { name: string; unit: "kg"; then: number; now: number; delta: number } | null;
  weight: { then: number; now: number; delta: number } | null;
  rows: ThenNowRow[];
  photos: { pose: string; then: PhotoRef; now: PhotoRef } | null;
  hasAnything: boolean;
}

export interface SeriesPoint {
  date: YMD;
  value: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** First vs latest of a series inside the range, each smoothed over up to three readings so one odd day doesn't decide it. */
export function rowFromSeries(key: string, label: string, unit: string, series: SeriesPoint[], from: YMD, to: YMD): ThenNowRow | null {
  const inside = series.filter((p) => p.date >= from && p.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  if (inside.length < 2) return null;
  // Smooth over up to three readings at each end, but never let the two ends share a reading.
  const k = Math.max(1, Math.min(3, Math.floor(inside.length / 2)));
  const then = r1(mean(inside.slice(0, k).map((p) => p.value)));
  const now = r1(mean(inside.slice(-k).map((p) => p.value)));
  return { key, label, unit, then, now, delta: r1(now - then) };
}

export function buildThenNow(input: {
  from: YMD;
  to: YMD;
  keyLift: { name: string; points: LiftPoint[] } | null;
  weights: WeightPoint[];
  rows: (ThenNowRow | null)[];
  photos: PhotoRef[];
}): ThenNow {
  const { from, to } = input;

  let lift: ThenNow["lift"] = null;
  const inRange = input.keyLift?.points.filter((p) => p.date >= from && p.date <= to) ?? [];
  if (input.keyLift && inRange.length >= 2) {
    const then = inRange[0].est1rm;
    const now = Math.max(...inRange.slice(-3).map((p) => p.est1rm));
    lift = { name: input.keyLift.name, unit: "kg", then, now, delta: r1(now - then) };
  }

  let weight: ThenNow["weight"] = null;
  const smoothed = movingAverage(input.weights.filter((w) => w.date >= from && w.date <= to)).filter((p) => p.average !== null);
  if (smoothed.length >= 2) {
    const then = smoothed[0].average as number;
    const now = smoothed[smoothed.length - 1].average as number;
    weight = { then, now, delta: r1(now - then) };
  }

  // A photo pair needs the same pose on two different days; front is preferred.
  let photos: ThenNow["photos"] = null;
  const inside = input.photos.filter((p) => p.takenOn >= from && p.takenOn <= to);
  const poses = [...new Set(inside.map((p) => p.pose))].sort((a, b) => (a === "front" ? -1 : b === "front" ? 1 : a.localeCompare(b)));
  for (const pose of poses) {
    const sameDays = inside.filter((p) => p.pose === pose).sort((a, b) => a.takenOn.localeCompare(b.takenOn));
    if (sameDays.length >= 2 && sameDays[0].takenOn !== sameDays[sameDays.length - 1].takenOn) {
      photos = { pose, then: sameDays[0], now: sameDays[sameDays.length - 1] };
      break;
    }
  }

  const rows = input.rows.filter((r): r is ThenNowRow => r !== null).slice(0, 2);
  return { from, to, lift, weight, rows, photos, hasAnything: lift !== null || weight !== null || rows.length > 0 || photos !== null };
}
