/**
 * "What did I do last time?" for each exercise: the most recent completed session that included it.
 * Pure so the picking rule is unit tested separately from the queries.
 */
export interface PastSet {
  exercise_id: string;
  session_id: string;
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
  is_warmup: boolean;
}

export interface PastSession {
  id: string;
  performed_on: string;
  completed_at: string | null;
}

export interface LastSessionSets {
  performedOn: string;
  sets: { setNumber: number; reps: number | null; weightKg: number | null; isWarmup: boolean }[];
}

export function pickLastSessions(sets: PastSet[], sessions: PastSession[]): Record<string, LastSessionSets> {
  const sessionById = new Map(sessions.filter((s) => s.completed_at !== null).map((s) => [s.id, s]));
  const latest = new Map<string, PastSession>();

  for (const set of sets) {
    const session = sessionById.get(set.session_id);
    if (!session) continue;
    const current = latest.get(set.exercise_id);
    const newer =
      !current ||
      session.performed_on > current.performed_on ||
      (session.performed_on === current.performed_on && (session.completed_at ?? "") > (current.completed_at ?? ""));
    if (newer) latest.set(set.exercise_id, session);
  }

  const out: Record<string, LastSessionSets> = {};
  for (const [exerciseId, session] of latest) {
    out[exerciseId] = {
      performedOn: session.performed_on,
      sets: sets
        .filter((s) => s.exercise_id === exerciseId && s.session_id === session.id)
        .sort((a, b) => a.set_number - b.set_number)
        .map((s) => ({ setNumber: s.set_number, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), isWarmup: s.is_warmup })),
    };
  }
  return out;
}

/** "60 kg × 8, 8, 7" style summary of a previous session's working sets. */
export function summariseLast(last: LastSessionSets): string {
  const working = last.sets.filter((s) => !s.isWarmup && s.reps !== null);
  if (working.length === 0) return "";
  const groups: { weight: number | null; reps: number[] }[] = [];
  for (const s of working) {
    const g = groups[groups.length - 1];
    if (g && g.weight === s.weightKg) g.reps.push(s.reps as number);
    else groups.push({ weight: s.weightKg, reps: [s.reps as number] });
  }
  return groups
    .map((g) => {
      const kg = g.weight && g.weight > 0 ? `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(g.weight)} kg × ` : "";
      return `${kg}${g.reps.join(", ")}`;
    })
    .join(" · ");
}
