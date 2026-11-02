import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums, Tables } from "@/lib/db/types";
import { pickLastSessions, type LastSessionSets } from "@/lib/training/last-session";
import { groupRecordsByExercise, type ExerciseRecord, type PrType } from "@/lib/training/pr";
import { weekStatus, type SessionRef, type WeekStatus } from "@/lib/training/schedule";
import { assembleTree, planWeeks, type ProgramTree } from "@/lib/training/tree";

type Db = SupabaseClient<Database>;

// --- exercises ----------------------------------------------------------------------------------------
export interface ExerciseRow {
  id: string;
  name: string;
  muscle_group: Enums<"muscle_group">;
  equipment: Enums<"equipment_type">;
  owner_coach_id: string | null;
  instructions: string | null;
  video_url: string | null;
  archived: boolean;
}

/** Everything the caller can see: the built-in library plus their coach's custom exercises. */
export async function listExercises(supabase: Db, opts: { includeArchived?: boolean } = {}): Promise<ExerciseRow[]> {
  const { data, error } = await supabase
    .from("exercises")
    .select("id, name, muscle_group, equipment, owner_coach_id, instructions, video_url, archived_at")
    .order("name")
    .limit(2000);
  if (error) throw error;
  return data
    .map((e) => ({
      id: e.id,
      name: e.name,
      muscle_group: e.muscle_group,
      equipment: e.equipment,
      owner_coach_id: e.owner_coach_id,
      instructions: e.instructions,
      video_url: e.video_url,
      archived: e.archived_at !== null,
    }))
    .filter((e) => opts.includeArchived || !e.archived);
}

// --- programs -----------------------------------------------------------------------------------------
export interface ProgramListItem {
  id: string;
  name: string;
  description: string;
  is_template: boolean;
  status: Enums<"program_status">;
  start_date: string | null;
  client_id: string | null;
  client_name: string | null;
  weeks: number;
  updated_at: string;
}

export async function listPrograms(supabase: Db): Promise<ProgramListItem[]> {
  const [programs, weeks, clients] = await Promise.all([
    supabase.from("programs").select("id, name, description, is_template, status, start_date, client_id, updated_at").order("updated_at", { ascending: false }).limit(1000),
    supabase.from("program_weeks").select("program_id").limit(20000),
    supabase.from("clients").select("id, full_name").limit(2000),
  ]);
  if (programs.error) throw programs.error;
  if (weeks.error) throw weeks.error;
  if (clients.error) throw clients.error;

  const weekCount = new Map<string, number>();
  for (const w of weeks.data) weekCount.set(w.program_id, (weekCount.get(w.program_id) ?? 0) + 1);
  const clientName = new Map(clients.data.map((c) => [c.id, c.full_name]));

  return programs.data.map((p) => ({
    ...p,
    client_name: p.client_id ? (clientName.get(p.client_id) ?? null) : null,
    weeks: weekCount.get(p.id) ?? 0,
  }));
}

export interface LoadedProgram {
  program: Tables<"programs">;
  tree: ProgramTree;
}

/** One program with its full tree. Three small queries keyed by program_id (denormalised on purpose). */
export async function getProgram(supabase: Db, programId: string): Promise<LoadedProgram | null> {
  const { data: program, error } = await supabase.from("programs").select("*").eq("id", programId).maybeSingle();
  if (error) throw error;
  if (!program) return null;

  const [weeks, days, exercises] = await Promise.all([
    supabase.from("program_weeks").select("id, position, name").eq("program_id", programId),
    supabase.from("program_days").select("id, week_id, position, name, notes").eq("program_id", programId),
    supabase
      .from("program_exercises")
      .select("id, day_id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes, superset_group")
      .eq("program_id", programId),
  ]);
  if (weeks.error) throw weeks.error;
  if (days.error) throw days.error;
  if (exercises.error) throw exercises.error;

  return { program, tree: assembleTree(program, weeks.data, days.data, exercises.data) };
}

// --- sessions -----------------------------------------------------------------------------------------
export interface SessionListItem {
  id: string;
  title: string;
  performed_on: string;
  completed_at: string | null;
  setCount: number;
  prCount: number;
}

export async function listSessions(supabase: Db, clientId: string, limit = 10): Promise<SessionListItem[]> {
  const { data: sessions, error } = await supabase
    .from("workout_sessions")
    .select("id, title, performed_on, completed_at")
    .eq("client_id", clientId)
    .order("performed_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.id);
  const [sets, prs] = await Promise.all([
    supabase.from("workout_sets").select("session_id").in("session_id", ids).eq("is_warmup", false),
    supabase.from("personal_records").select("session_id, exercise_id").in("session_id", ids).eq("is_baseline", false),
  ]);
  if (sets.error) throw sets.error;
  if (prs.error) throw prs.error;
  const setCounts = new Map<string, number>();
  for (const r of sets.data) setCounts.set(r.session_id, (setCounts.get(r.session_id) ?? 0) + 1);
  // A "PR" to a person is a lift that went up, however many kinds of record (heaviest, estimated 1RM) it set.
  const liftsWithPr = new Map<string, Set<string>>();
  for (const r of prs.data) liftsWithPr.set(r.session_id, (liftsWithPr.get(r.session_id) ?? new Set()).add(r.exercise_id));
  const prCounts = new Map([...liftsWithPr].map(([id, lifts]) => [id, lifts.size]));
  return sessions.map((s) => ({ ...s, setCount: setCounts.get(s.id) ?? 0, prCount: prCounts.get(s.id) ?? 0 }));
}

export interface SessionDetail {
  session: Tables<"workout_sessions">;
  exercises: {
    exerciseId: string;
    name: string;
    sets: { id: string; setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null; isWarmup: boolean }[];
  }[];
  prs: { exerciseId: string; name: string; type: PrType; value: number; previousValue: number | null; isBaseline: boolean }[];
}

export async function getSessionDetail(supabase: Db, sessionId: string): Promise<SessionDetail | null> {
  const { data: session, error } = await supabase.from("workout_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (error) throw error;
  if (!session) return null;

  const [sets, prs] = await Promise.all([
    supabase.from("workout_sets").select("id, exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup").eq("session_id", sessionId).order("position").order("set_number"),
    supabase.from("personal_records").select("exercise_id, type, value, previous_value, is_baseline").eq("session_id", sessionId),
  ]);
  if (sets.error) throw sets.error;
  if (prs.error) throw prs.error;

  const exerciseIds = [...new Set([...sets.data.map((s) => s.exercise_id), ...prs.data.map((p) => p.exercise_id)])];
  const names = new Map<string, string>();
  if (exerciseIds.length > 0) {
    const { data: ex, error: exError } = await supabase.from("exercises").select("id, name").in("id", exerciseIds);
    if (exError) throw exError;
    for (const e of ex) names.set(e.id, e.name);
  }

  const grouped: SessionDetail["exercises"] = [];
  for (const s of sets.data) {
    let g = grouped.find((x) => x.exerciseId === s.exercise_id);
    if (!g) {
      g = { exerciseId: s.exercise_id, name: names.get(s.exercise_id) ?? "Exercise", sets: [] };
      grouped.push(g);
    }
    g.sets.push({ id: s.id, setNumber: s.set_number, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), rpe: s.rpe === null ? null : Number(s.rpe), isWarmup: s.is_warmup });
  }

  return {
    session,
    exercises: grouped,
    prs: prs.data.map((p) => ({
      exerciseId: p.exercise_id,
      name: names.get(p.exercise_id) ?? "Exercise",
      type: p.type,
      value: Number(p.value),
      previousValue: p.previous_value === null ? null : Number(p.previous_value),
      isBaseline: p.is_baseline,
    })),
  };
}

// --- the logger ---------------------------------------------------------------------------------------
export interface LoggerExercise {
  key: string;
  exerciseId: string;
  name: string;
  equipment: Enums<"equipment_type">;
  programExerciseId: string | null;
  targetSets: number;
  targetReps: string;
  targetLoadKg: number | null;
  targetRpe: number | null;
  restSeconds: number | null;
  notes: string;
  /** The coach's coaching cues for the exercise (empty if none), and a link to a demo video. */
  cues: string;
  videoUrl: string | null;
  last: LastSessionSets | null;
}

export interface SavedSet {
  exerciseId: string;
  position: number;
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
}

export interface LoggerData {
  sessionId: string;
  title: string;
  performedOn: string;
  notes: string;
  exercises: LoggerExercise[];
  saved: SavedSet[];
  catalog: { id: string; name: string; muscle_group: Enums<"muscle_group">; equipment: Enums<"equipment_type">; cues: string; videoUrl: string | null }[];
}

export async function getLoggerData(supabase: Db, sessionId: string, clientId: string): Promise<LoggerData | null> {
  const { data: session, error } = await supabase.from("workout_sessions").select("*").eq("id", sessionId).eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  if (!session) return null;

  const [catalog, saved, planned] = await Promise.all([
    listExercises(supabase),
    supabase.from("workout_sets").select("exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup").eq("session_id", sessionId).order("position").order("set_number"),
    session.program_day_id
      ? supabase
          .from("program_exercises")
          .select("id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes")
          .eq("day_id", session.program_day_id)
          .order("position")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (saved.error) throw saved.error;
  if (planned.error) throw planned.error;

  const info = new Map(catalog.map((e) => [e.id, e]));
  const savedSets: SavedSet[] = saved.data.map((s) => ({
    exerciseId: s.exercise_id,
    position: s.position,
    setNumber: s.set_number,
    reps: s.reps,
    weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
    rpe: s.rpe === null ? null : Number(s.rpe),
    isWarmup: s.is_warmup,
  }));

  // Exercise ids to look history up for: planned ones plus anything already logged in this session.
  const ids = [...new Set([...planned.data.map((p) => p.exercise_id), ...savedSets.map((s) => s.exerciseId)])];
  const last = await lastSessionFor(supabase, clientId, ids, sessionId);

  const exercises: LoggerExercise[] = planned.data.map((p) => {
    const e = info.get(p.exercise_id);
    return {
      key: p.id,
      exerciseId: p.exercise_id,
      name: e?.name ?? "Exercise",
      equipment: e?.equipment ?? "other",
      programExerciseId: p.id,
      targetSets: p.sets,
      targetReps: p.reps,
      targetLoadKg: p.target_load_kg === null ? null : Number(p.target_load_kg),
      targetRpe: p.target_rpe === null ? null : Number(p.target_rpe),
      restSeconds: p.rest_seconds,
      notes: p.notes,
      cues: e?.instructions ?? "",
      videoUrl: e?.video_url ?? null,
      last: last[p.exercise_id] ?? null,
    };
  });

  // Exercises logged here that weren't in the plan (added on the fly) keep their order.
  for (const s of savedSets) {
    if (exercises.some((x) => x.exerciseId === s.exerciseId)) continue;
    const e = info.get(s.exerciseId);
    exercises.push({
      key: `adhoc-${s.exerciseId}`,
      exerciseId: s.exerciseId,
      name: e?.name ?? "Exercise",
      equipment: e?.equipment ?? "other",
      programExerciseId: null,
      targetSets: 3,
      targetReps: "",
      targetLoadKg: null,
      targetRpe: null,
      restSeconds: 90,
      notes: "",
      cues: e?.instructions ?? "",
      videoUrl: e?.video_url ?? null,
      last: last[s.exerciseId] ?? null,
    });
  }

  return {
    sessionId,
    title: session.title,
    performedOn: session.performed_on,
    notes: session.notes,
    exercises,
    saved: savedSets,
    catalog: catalog.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, cues: e.instructions ?? "", videoUrl: e.video_url })),
  };
}

/** Most recent completed session per exercise, excluding the session being logged. */
export async function lastSessionFor(supabase: Db, clientId: string, exerciseIds: string[], excludeSessionId: string): Promise<Record<string, LastSessionSets>> {
  if (exerciseIds.length === 0) return {};
  const { data: sets, error } = await supabase
    .from("workout_sets")
    .select("exercise_id, session_id, set_number, reps, weight_kg, is_warmup")
    .eq("client_id", clientId)
    .in("exercise_id", exerciseIds)
    .neq("session_id", excludeSessionId)
    .order("created_at", { ascending: false })
    .limit(600);
  if (error) throw error;
  const sessionIds = [...new Set(sets.map((s) => s.session_id))];
  if (sessionIds.length === 0) return {};
  const { data: sessions, error: sessionError } = await supabase.from("workout_sessions").select("id, performed_on, completed_at").in("id", sessionIds);
  if (sessionError) throw sessionError;
  return pickLastSessions(sets, sessions);
}

// --- the client's current plan ------------------------------------------------------------------------
export interface ClientTraining {
  program: { id: string; name: string; startDate: string; weekdays: number[] } | null;
  tree: ProgramTree | null;
  week: WeekStatus | null;
  recent: SessionListItem[];
  /** One row per exercise, newest first, with the heaviest lift and estimated 1RM together. */
  recentPrs: (ExerciseRecord & { exerciseName: string })[];
}

/** Active program + where the client is in it + recent sessions and PRs. Used by both the client's Train tab and the coach's client page. */
export async function getClientTraining(supabase: Db, clientId: string, today: string): Promise<ClientTraining> {
  const { data: active, error } = await supabase.from("programs").select("id").eq("client_id", clientId).eq("status", "active").maybeSingle();
  if (error) throw error;

  const loaded = active ? await getProgram(supabase, active.id) : null;
  const [recent, prRows] = await Promise.all([
    listSessions(supabase, clientId, 10),
    supabase
      .from("personal_records")
      .select("exercise_id, type, value, achieved_on")
      .eq("client_id", clientId)
      .eq("is_baseline", false)
      .order("achieved_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  if (prRows.error) throw prRows.error;

  const grouped = groupRecordsByExercise(prRows.data.map((p) => ({ exerciseId: p.exercise_id, type: p.type, value: Number(p.value), achievedOn: p.achieved_on }))).slice(0, 6);
  const names = new Map<string, string>();
  if (grouped.length > 0) {
    const { data: ex, error: exError } = await supabase.from("exercises").select("id, name").in("id", grouped.map((g) => g.exerciseId));
    if (exError) throw exError;
    for (const e of ex) names.set(e.id, e.name);
  }
  const recentPrs = grouped.map((g) => ({ ...g, exerciseName: names.get(g.exerciseId) ?? "Exercise" }));

  if (!loaded || !loaded.program.start_date) {
    return { program: null, tree: null, week: null, recent, recentPrs };
  }

  // Sessions inside the current program window, to colour in the week.
  const { data: refs, error: refError } = await supabase
    .from("workout_sessions")
    .select("id, program_day_id, performed_on, completed_at")
    .eq("client_id", clientId)
    .eq("program_id", loaded.program.id)
    .gte("performed_on", loaded.program.start_date);
  if (refError) throw refError;
  const sessionRefs: SessionRef[] = refs.map((r) => ({ id: r.id, programDayId: r.program_day_id, performedOn: r.performed_on, completed: r.completed_at !== null }));

  const week = weekStatus(
    { startDate: loaded.program.start_date, weekdays: loaded.program.schedule_weekdays, weeks: planWeeks(loaded.tree) },
    sessionRefs,
    today,
  );
  return {
    program: { id: loaded.program.id, name: loaded.program.name, startDate: loaded.program.start_date, weekdays: loaded.program.schedule_weekdays },
    tree: loaded.tree,
    week,
    recent,
    recentPrs,
  };
}
