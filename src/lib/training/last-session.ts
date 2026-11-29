/**
 * "What did I do last time?" for each exercise: the most recent completed session that did at least as many working sets as are
 * planned now, so every row has its own previous value; if none ever did that many, simply the most recent one.
 * Pure so the picking rule is unit tested separately from the queries.
 */
import { formatDistance, formatDuration, type ExerciseType } from "./exercise-types";

export interface PastSet {
  exercise_id: string;
  session_id: string;
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
  is_warmup: boolean;
  duration_seconds?: number | null;
  distance_m?: number | null;
}

export interface PastSession {
  id: string;
  performed_on: string;
  completed_at: string | null;
}

export interface LastSessionSets {
  performedOn: string;
  /** True when a more recent session was passed over because it had fewer sets than are planned now. */
  passedOver?: boolean;
  sets: { setNumber: number; reps: number | null; weightKg: number | null; isWarmup: boolean; durationSeconds?: number | null; distanceM?: number | null }[];
}

const newerFirst = (a: PastSession, b: PastSession) => b.performed_on.localeCompare(a.performed_on) || (b.completed_at ?? "").localeCompare(a.completed_at ?? "");

/** `wanted` is how many working sets are planned now, per exercise. An exercise left out takes the most recent session. */
export function pickLastSessions(sets: PastSet[], sessions: PastSession[], wanted: Record<string, number> = {}): Record<string, LastSessionSets> {
  const sessionById = new Map(sessions.filter((s) => s.completed_at !== null).map((s) => [s.id, s]));
  /** Per exercise: the finished sessions that included it, with how many working sets each did. */
  const done = new Map<string, Map<string, number>>();
  for (const set of sets) {
    if (!sessionById.has(set.session_id)) continue;
    const mine = done.get(set.exercise_id) ?? new Map<string, number>();
    mine.set(set.session_id, (mine.get(set.session_id) ?? 0) + (set.is_warmup ? 0 : 1));
    done.set(set.exercise_id, mine);
  }

  const out: Record<string, LastSessionSets> = {};
  for (const [exerciseId, mine] of done) {
    const ordered = [...mine.keys()].map((id) => sessionById.get(id) as PastSession).sort(newerFirst);
    const session = ordered.find((s) => (mine.get(s.id) ?? 0) >= (wanted[exerciseId] ?? 0)) ?? ordered[0];
    out[exerciseId] = {
      performedOn: session.performed_on,
      ...(session.id === ordered[0].id ? {} : { passedOver: true }),
      sets: sets
        .filter((s) => s.exercise_id === exerciseId && s.session_id === session.id)
        .sort((a, b) => a.set_number - b.set_number)
        .map((s) => ({ setNumber: s.set_number, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), isWarmup: s.is_warmup, durationSeconds: s.duration_seconds ?? null, distanceM: s.distance_m == null ? null : Number(s.distance_m) })),
    };
  }
  return out;
}

/**
 * "60 kg × 8, 8, 7" style summary of a previous session's working sets. For a timed or distance exercise it reads
 * "1:30 · 1:15" or "5.2 km in 30:00", whichever the type uses.
 */
export function summariseLast(last: LastSessionSets, type: ExerciseType = "weight_reps"): string {
  if (type === "duration" || type === "distance_duration" || type === "weight_duration") {
    const working = last.sets.filter((s) => !s.isWarmup && (s.durationSeconds ?? 0) + (s.distanceM ?? 0) > 0);
    return working
      .map((s) => {
        const kg = type === "weight_duration" && s.weightKg && s.weightKg > 0 ? `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(s.weightKg)} kg · ` : "";
        const dist = type === "distance_duration" && s.distanceM ? formatDistance(s.distanceM) : "";
        const time = s.durationSeconds ? formatDuration(s.durationSeconds) : "";
        return `${kg}${dist && time ? `${dist} in ${time}` : dist || time}`;
      })
      .join(" · ");
  }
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
