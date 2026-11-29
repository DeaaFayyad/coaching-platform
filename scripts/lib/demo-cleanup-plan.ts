/** The rules of `npm run demo:cleanup`: what in the demo was made by trying the app out. Pure, so they are tested directly. */

/** Whose requests are cleared, and whose workouts. */
export const REQUEST_CLIENTS = ["olivia", "chloe", "mia", "noah"] as const;
export const WORKOUT_CLIENTS = ["mia"] as const;

/**
 * The seed writes every workout as exactly 55 minutes long (to the millisecond, and moving the dates keeps it so). A workout
 * started and finished in the app never is, so anything else, including one still in progress, was made by trying it out.
 */
export const SEEDED_SESSION_MS = 55 * 60 * 1000;

export const isSeededSession = (s: { started_at: string | null; completed_at: string | null }): boolean =>
  s.started_at !== null && s.completed_at !== null && Date.parse(s.completed_at) - Date.parse(s.started_at) === SEEDED_SESSION_MS;

export const testSessions = <T extends { started_at: string | null; completed_at: string | null }>(sessions: T[]): T[] => sessions.filter((s) => !isSeededSession(s));

/** The PR milestones that only a removed workout earned: no record of that lift on that day is left. */
export function orphanedPrKeys(removed: { exercise_id: string; achieved_on: string }[], left: { exercise_id: string; achieved_on: string }[]): string[] {
  const still = new Set(left.map((r) => `${r.exercise_id}:${r.achieved_on}`));
  return [...new Set(removed.map((r) => `${r.exercise_id}:${r.achieved_on}`))].filter((k) => !still.has(k)).map((k) => `pr:${k}`);
}
