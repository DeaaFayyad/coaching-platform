import { addDays, daysBetween, type YMD } from "@/lib/format/au";

/** The first 90 days are the highest-churn stretch, so they get their own checkpoints and recaps. */
export const CHECKPOINTS = [
  { key: "day1", day: 0, label: "Day 1" },
  { key: "week1", day: 7, label: "Week 1" },
  { key: "day30", day: 30, label: "Day 30" },
  { key: "day60", day: 60, label: "Day 60" },
  { key: "day90", day: 90, label: "Day 90" },
] as const;

export interface Checkpoint {
  key: (typeof CHECKPOINTS)[number]["key"];
  label: string;
  date: YMD;
  reached: boolean;
}

export interface Journey {
  /** Week 1 is the first seven days. */
  weekNumber: number;
  dayNumber: number;
  checkpoints: Checkpoint[];
  next: Checkpoint | null;
  /** 0 to 1 toward the next checkpoint (or, past day 90, toward the next 30-day mark). */
  progress: number;
  inFirst90: boolean;
}

export function journey(startDate: YMD, today: YMD): Journey {
  const days = Math.max(0, daysBetween(startDate, today));
  const checkpoints = CHECKPOINTS.map((c) => ({ key: c.key, label: c.label, date: addDays(startDate, c.day), reached: days >= c.day }));
  const next = checkpoints.find((c) => !c.reached) ?? null;
  let progress: number;
  if (next) {
    const prev = [...checkpoints].reverse().find((c) => c.reached);
    const from = prev ? daysBetween(startDate, prev.date) : 0;
    const to = daysBetween(startDate, next.date);
    progress = to === from ? 0 : (days - from) / (to - from);
  } else {
    progress = ((days - 90) % 30) / 30;
  }
  return { weekNumber: Math.floor(days / 7) + 1, dayNumber: days + 1, checkpoints, next, progress: Math.max(0, Math.min(1, progress)), inFirst90: days < 90 };
}

/** The recaps due by day: 30, 60, 90, then every 30 days after that ("monthly"). */
export function recapDays(startDate: YMD, today: YMD): number[] {
  const days = daysBetween(startDate, today);
  const out: number[] = [];
  for (let d = 30; d <= days; d += 30) out.push(d);
  return out;
}
