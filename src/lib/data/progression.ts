import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { suggestProgressions, type Progression, type RecentSets } from "@/lib/training/progression";
import type { ProgramTree } from "@/lib/training/tree";
import { getClientTraining, type ClientTraining } from "./training";

type Db = SupabaseClient<Database>;

export interface ProgressionResult {
  suggestions: Progression[];
  /** The plan week the suggestions apply from (this week), and the plan, for approving. */
  fromWeek: number;
  tree: ProgramTree | null;
}

/**
 * The "ready to add weight?" suggestions for one client: for the lifts in their plan this week, what their last two sessions say.
 * Read as the coach. Suggestions the coach already approved or dismissed are left out.
 */
export async function getProgressionSuggestions(db: Db, clientId: string, today: YMD, loaded?: ClientTraining): Promise<ProgressionResult> {
  const training = loaded ?? (await getClientTraining(db, clientId, today));
  const { tree, week } = training;
  if (!tree || !week || week.phase !== "active") return { suggestions: [], fromWeek: 0, tree };
  const thisWeek = tree.weeks[week.weekIndex];
  if (!thisWeek) return { suggestions: [], fromWeek: week.weekIndex, tree };

  const planned = new Map<string, { reps: string; targetRpe: number | null; targetLoadKg: number | null }>();
  for (const d of thisWeek.days) for (const e of d.exercises) if (!planned.has(e.exercise_id)) planned.set(e.exercise_id, { reps: e.reps, targetRpe: e.target_rpe, targetLoadKg: e.target_load_kg });
  const ids = [...planned.keys()];
  if (ids.length === 0) return { suggestions: [], fromWeek: week.weekIndex, tree };

  const since = addDays(today, -60);
  const [exercises, sessions, decided] = await Promise.all([
    db.from("exercises").select("id, name, equipment, exercise_type").in("id", ids),
    db.from("workout_sessions").select("id, performed_on").eq("client_id", clientId).not("completed_at", "is", null).gte("performed_on", since).order("performed_on", { ascending: false }).limit(60),
    db.from("progression_decisions").select("key").eq("client_id", clientId),
  ]);
  if (exercises.error) throw exercises.error;
  if (sessions.error) throw sessions.error;
  if (decided.error) throw decided.error;
  const sessionIds = sessions.data.map((s) => s.id);
  const sets = sessionIds.length > 0 ? await db.from("workout_sets").select("session_id, exercise_id, weight_kg, reps, rpe, is_warmup").eq("client_id", clientId).in("session_id", sessionIds).in("exercise_id", ids).limit(5000) : { data: [], error: null };
  if (sets.error) throw sets.error;

  const dayOf = new Map(sessions.data.map((s) => [s.id, s.performed_on]));
  const bySession = new Map<string, Map<string, RecentSets>>();
  for (const s of sets.data) {
    const on = dayOf.get(s.session_id);
    if (!on) continue;
    const perExercise = bySession.get(s.exercise_id) ?? new Map<string, RecentSets>();
    const entry = perExercise.get(s.session_id) ?? { performedOn: on, sets: [] };
    entry.sets.push({ weightKg: s.weight_kg === null ? null : Number(s.weight_kg), reps: s.reps, rpe: s.rpe === null ? null : Number(s.rpe), isWarmup: s.is_warmup });
    perExercise.set(s.session_id, entry);
    bySession.set(s.exercise_id, perExercise);
  }

  const skip = new Set(decided.data.map((d) => d.key));
  const all = suggestProgressions(
    exercises.data.map((e) => ({
      exercise: { exerciseId: e.id, name: e.name, equipment: e.equipment, exerciseType: e.exercise_type, ...(planned.get(e.id) as { reps: string; targetRpe: number | null; targetLoadKg: number | null }) },
      recent: [...(bySession.get(e.id)?.values() ?? [])].sort((a, b) => b.performedOn.localeCompare(a.performedOn)),
    })),
  );
  return { suggestions: all.filter((p) => !skip.has(p.key)), fromWeek: week.weekIndex, tree };
}
