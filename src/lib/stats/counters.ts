import { daysBetween, type YMD } from "@/lib/format/au";

/**
 * Totals that only ever go up. They are the answer to "have I done anything?" on a rough week: nothing a client does or
 * doesn't do can make one of these smaller.
 */
export interface CounterInput {
  completedSessions: number;
  /** Working sets only. Warm-ups and sets without a weight and reps do not add to the total lifted. */
  sets: { weightKg: number | null; reps: number | null; isWarmup: boolean }[];
  checkInsSubmitted: number;
  startDate: YMD;
  today: YMD;
}

export interface Counters {
  totalSessions: number;
  totalKgLifted: number;
  totalCheckIns: number;
  weeksWithCoach: number;
}

export const kgLiftedBySets = (sets: CounterInput["sets"]): number =>
  Math.round(sets.reduce((sum, s) => (!s.isWarmup && s.weightKg !== null && s.weightKg > 0 && s.reps !== null && s.reps > 0 ? sum + s.weightKg * s.reps : sum), 0));

export function counters(i: CounterInput): Counters {
  return {
    totalSessions: i.completedSessions,
    totalKgLifted: kgLiftedBySets(i.sets),
    totalCheckIns: i.checkInsSubmitted,
    // Week 1 is the first seven days.
    weeksWithCoach: Math.max(1, Math.floor(daysBetween(i.startDate, i.today) / 7) + 1),
  };
}
