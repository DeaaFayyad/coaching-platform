import { addDays, weekStart, type YMD } from "@/lib/format/au";

export interface VolumeSet {
  date: YMD;
  weightKg: number | null;
  reps: number | null;
  isWarmup: boolean;
}

/** kg × reps per training week (Monday start), working sets only. */
export function weeklyVolume(sets: VolumeSet[]): Map<YMD, number> {
  const out = new Map<YMD, number>();
  for (const s of sets) {
    if (s.isWarmup || !s.weightKg || s.weightKg <= 0 || !s.reps || s.reps <= 0) continue;
    const w = weekStart(s.date);
    out.set(w, (out.get(w) ?? 0) + s.weightKg * s.reps);
  }
  return out;
}

/**
 * Whether this week's volume is up on the recent average (the last four weeks that had any). A nice thing to be able to say,
 * never a target: no result here is ever shown as a shortfall.
 */
export function volumeUp(volumes: Map<YMD, number>, thisWeek: YMD): { up: boolean; pct: number } {
  const current = volumes.get(thisWeek) ?? 0;
  const prior: number[] = [];
  for (let k = 1; k <= 8 && prior.length < 4; k++) {
    const v = volumes.get(addDays(thisWeek, -7 * k));
    if (v) prior.push(v);
  }
  if (current <= 0 || prior.length === 0) return { up: false, pct: 0 };
  const avg = prior.reduce((a, b) => a + b, 0) / prior.length;
  const pct = Math.round(((current - avg) / avg) * 100);
  return { up: pct >= 5, pct };
}
