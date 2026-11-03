import { CHECKIN_STEPS, EARLY_KEYS, EARLY_WINDOW_DAYS, KG_STEPS, SESSION_STEPS } from "./milestones";

/**
 * "Next milestone": the goal-gradient view. Early on it is the first-week quick wins; later the next round number. Always
 * framed as what is left to do, close enough to feel reachable (items are ordered nearest first).
 */
export interface NextMilestone {
  key: string;
  title: string;
  remaining: number;
  unit: string;
  /** 0 to 1 between the previous step and this one. */
  progress: number;
}

const EARLY_COPY: Record<(typeof EARLY_KEYS)[number], string> = {
  "early:first_workout": "Log your first workout",
  "early:first_checkin": "Send your first check-in",
  "early:first_meal": "Log your first meal",
  "early:first_week": "Finish your first week",
  "early:first_pr": "Set your first PR",
};

function stepAfter(value: number, steps: readonly number[]): { prev: number; next: number } | null {
  const next = steps.find((s) => s > value);
  if (next === undefined) return null;
  const prev = [...steps].reverse().find((s) => s <= value) ?? 0;
  return { prev, next };
}

/** A lift's next round-number target: every 5 kg to 50, every 10 to 200, every 25 after. */
export function nextLiftTarget(est1rm: number): { prev: number; next: number } {
  const step = est1rm < 50 ? 5 : est1rm < 200 ? 10 : 25;
  const prev = Math.floor(est1rm / step) * step;
  return { prev, next: prev + step };
}

export function nextMilestones(i: { daysIn: number; reachedKeys: Set<string>; totalSessions: number; totalKgLifted: number; totalCheckIns: number; keyLift: { name: string; est1rm: number } | null }): NextMilestone[] {
  // First steps are offered in the first month only, and never "finish your first week" once that week is over (whether or
  // not it was an active one: it can't be finished any more).
  const early: NextMilestone[] = i.daysIn > EARLY_WINDOW_DAYS ? [] : EARLY_KEYS.filter((k) => !i.reachedKeys.has(k) && !(k === "early:first_week" && i.daysIn >= 7)).map((k) => ({ key: k, title: EARLY_COPY[k], remaining: 1, unit: "step", progress: 0 }));

  const later: NextMilestone[] = [];
  const s = stepAfter(i.totalSessions, SESSION_STEPS);
  if (s) later.push({ key: `sessions:${s.next}`, title: `Your ${s.next}th workout`, remaining: s.next - i.totalSessions, unit: s.next - i.totalSessions === 1 ? "workout" : "workouts", progress: (i.totalSessions - s.prev) / (s.next - s.prev) });
  const k = stepAfter(i.totalKgLifted, KG_STEPS);
  if (k) later.push({ key: `kg:${k.next}`, title: `${new Intl.NumberFormat("en-AU").format(k.next)} kg lifted in total`, remaining: k.next - i.totalKgLifted, unit: "kg", progress: (i.totalKgLifted - k.prev) / (k.next - k.prev) });
  const c = stepAfter(i.totalCheckIns, CHECKIN_STEPS);
  if (c && i.totalCheckIns > 0) later.push({ key: `checkins:${c.next}`, title: `Your ${c.next}th check-in`, remaining: c.next - i.totalCheckIns, unit: c.next - i.totalCheckIns === 1 ? "check-in" : "check-ins", progress: (i.totalCheckIns - c.prev) / (c.next - c.prev) });
  if (i.keyLift) {
    const t = nextLiftTarget(i.keyLift.est1rm);
    later.push({ key: `lift:${t.next}`, title: `${t.next} kg ${i.keyLift.name}`, remaining: Math.round((t.next - i.keyLift.est1rm) * 10) / 10, unit: "kg to go", progress: (i.keyLift.est1rm - t.prev) / (t.next - t.prev) });
  }
  later.sort((a, b) => b.progress - a.progress);
  return [...early, ...later].slice(0, 3);
}
