import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { isExerciseType, type ExerciseType } from "@/lib/training/exercise-types";
import { buildRecords, type ExerciseRecords, type HistorySet } from "@/lib/training/records";

type Db = SupabaseClient<Database>;

export interface RecordsPageData {
  records: (ExerciseRecords & { name: string; type: ExerciseType; muscleGroup: string })[];
  sessions: number;
}

/** Everything a client has done best, from their own sets. Read as the signed-in person (a client their own, a coach their client's). */
export async function getRecordsData(db: Db, clientId: string): Promise<RecordsPageData> {
  const [sets, sessions] = await Promise.all([
    db.from("workout_sets").select("exercise_id, session_id, reps, weight_kg, is_warmup, duration_seconds, distance_m").eq("client_id", clientId).order("created_at", { ascending: false }).limit(8000),
    db.from("workout_sessions").select("id, performed_on, completed_at").eq("client_id", clientId).not("completed_at", "is", null).limit(3000),
  ]);
  if (sets.error) throw sets.error;
  if (sessions.error) throw sessions.error;
  const dayOf = new Map(sessions.data.map((s) => [s.id, s.performed_on]));
  const history: HistorySet[] = sets.data.flatMap((s) => {
    const on = dayOf.get(s.session_id);
    return on ? [{ exerciseId: s.exercise_id, sessionId: s.session_id, performedOn: on, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), durationSeconds: s.duration_seconds, distanceM: s.distance_m === null ? null : Number(s.distance_m), isWarmup: s.is_warmup }] : [];
  });

  const ids = [...new Set(history.map((h) => h.exerciseId))];
  const info = new Map<string, { name: string; type: ExerciseType; muscleGroup: string }>();
  if (ids.length > 0) {
    const { data, error } = await db.from("exercises").select("id, name, muscle_group, exercise_type").in("id", ids);
    if (error) throw error;
    for (const e of data) info.set(e.id, { name: e.name, type: isExerciseType(e.exercise_type) ? e.exercise_type : "weight_reps", muscleGroup: e.muscle_group });
  }
  const records = buildRecords(history, (id) => info.get(id)?.type ?? "weight_reps")
    .map((r) => ({ ...r, name: info.get(r.exerciseId)?.name ?? "Exercise", type: info.get(r.exerciseId)?.type ?? ("weight_reps" as ExerciseType), muscleGroup: info.get(r.exerciseId)?.muscleGroup ?? "full_body" }))
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
  return { records, sessions: sessions.data.length };
}

export interface CalendarDay {
  date: YMD;
  sessions: { id: string; title: string; sets: number }[];
}

/** Finished workouts in one calendar month (YYYY-MM-01 to the end), grouped by day. */
export async function getCalendarMonth(db: Db, clientId: string, monthStart: YMD): Promise<CalendarDay[]> {
  const next = new Date(`${monthStart}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const end = addDays(next.toISOString().slice(0, 10), -1);
  const { data: sessions, error } = await db.from("workout_sessions").select("id, title, performed_on").eq("client_id", clientId).not("completed_at", "is", null).gte("performed_on", monthStart).lte("performed_on", end).order("performed_on").limit(200);
  if (error) throw error;
  if (sessions.length === 0) return [];
  const { data: sets, error: setError } = await db.from("workout_sets").select("session_id").in("session_id", sessions.map((s) => s.id)).eq("is_warmup", false).limit(5000);
  if (setError) throw setError;
  const counts = new Map<string, number>();
  for (const s of sets) counts.set(s.session_id, (counts.get(s.session_id) ?? 0) + 1);
  const byDay = new Map<string, CalendarDay>();
  for (const s of sessions) {
    const day = byDay.get(s.performed_on) ?? { date: s.performed_on, sessions: [] };
    day.sessions.push({ id: s.id, title: s.title, sets: counts.get(s.id) ?? 0 });
    byDay.set(s.performed_on, day);
  }
  return [...byDay.values()];
}
