import { EARLY_WINDOW_DAYS } from "./milestones";

/** Not before day 3 (nothing is expected yet) and not after the first month (an old client who is quiet is a different question). */
export const NUDGE_FROM_DAY = 3;
export const NUDGE_UNTIL_DAY = EARLY_WINDOW_DAYS;

/**
 * What a new client hasn't done yet that most people have by now, from what actually happened (sessions, meals, check-ins),
 * never from stored milestone rows, which only exist once something has looked at the client. Empty outside days 3 to 30.
 */
export function earlyGaps(i: { daysIn: number; hasWorkout: boolean; hasMeal: boolean; hasCheckIn: boolean }): string[] {
  if (i.daysIn < NUDGE_FROM_DAY || i.daysIn > NUDGE_UNTIL_DAY) return [];
  return [
    !i.hasWorkout ? "hasn't logged a workout" : null,
    !i.hasMeal ? "hasn't logged a meal" : null,
    i.daysIn >= 8 && !i.hasCheckIn ? "hasn't sent a check-in" : null,
  ].filter((x): x is string => x !== null);
}
