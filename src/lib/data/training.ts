import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums, Tables } from "@/lib/db/types";
import { isExerciseType, type ExerciseType } from "@/lib/training/exercise-types";
import { muscleVolume, sessionTotals, workoutSeconds, type MuscleVolume, type SessionTotals, type StatExercise, type StatSet } from "@/lib/training/session-stats";
import { pickLastSessions, type LastSessionSets } from "@/lib/training/last-session";
import { foldBests, groupRecordsByExercise, type ExerciseRecord, type PrType } from "@/lib/training/pr";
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
  /** How a set of it is logged. */
  exercise_type: ExerciseType;
  /** 'builtin', 'free-exercise-db' or 'coach'. */
  source: string;
  /** Everyday alternative names ("rdl"), for search. */
  aliases: string[];
  primary_muscles: string[];
  category: string | null;
  /** A common, hand-checked lift: ranks first in search. */
  popular: boolean;
}

/** Everything the caller can see: the built-in library plus their coach's custom exercises. */
export async function listExercises(supabase: Db, opts: { includeArchived?: boolean } = {}): Promise<ExerciseRow[]> {
  const { data, error } = await supabase
    .from("exercises")
    .select("id, name, muscle_group, equipment, owner_coach_id, instructions, video_url, archived_at, exercise_type, source, aliases, primary_muscles, category, popular")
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
      exercise_type: e.exercise_type,
      source: e.source,
      aliases: e.aliases,
      primary_muscles: e.primary_muscles,
      category: e.category,
      popular: e.popular,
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
    type: ExerciseType;
    muscleGroup: string;
    /** What the client wrote about it in this session, and whether they skipped it. */
    note: string;
    skipped: boolean;
    sets: { id: string; setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null; isWarmup: boolean; setType: "normal" | "warmup" | "drop" | "failure"; durationSeconds: number | null; distanceM: number | null }[];
  }[];
  prs: { id: string; exerciseId: string; name: string; type: PrType; value: number; previousValue: number | null; isBaseline: boolean }[];
  /** Worked out from the sets: working sets, kg lifted, and how long it took. */
  totals: SessionTotals;
  elapsedSeconds: number | null;
  muscles: MuscleVolume[];
}

export async function getSessionDetail(supabase: Db, sessionId: string): Promise<SessionDetail | null> {
  const { data: session, error } = await supabase.from("workout_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (error) throw error;
  if (!session) return null;

  const [sets, prs, notes] = await Promise.all([
    supabase.from("workout_sets").select("id, exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup, set_type, duration_seconds, distance_m").eq("session_id", sessionId).order("position").order("set_number"),
    supabase.from("personal_records").select("id, exercise_id, type, value, previous_value, is_baseline").eq("session_id", sessionId),
    supabase.from("workout_exercise_notes").select("exercise_id, note, skipped").eq("session_id", sessionId).limit(100),
  ]);
  if (sets.error) throw sets.error;
  if (prs.error) throw prs.error;
  if (notes.error) throw notes.error;

  const exerciseIds = [...new Set([...sets.data.map((s) => s.exercise_id), ...prs.data.map((p) => p.exercise_id), ...notes.data.map((n) => n.exercise_id)])];
  const info = new Map<string, StatExercise>();
  if (exerciseIds.length > 0) {
    const { data: ex, error: exError } = await supabase.from("exercises").select("id, name, muscle_group, exercise_type").in("id", exerciseIds);
    if (exError) throw exError;
    for (const e of ex) info.set(e.id, { id: e.id, name: e.name, muscleGroup: e.muscle_group, type: isExerciseType(e.exercise_type) ? e.exercise_type : "weight_reps" });
  }
  const noteOf = new Map(notes.data.map((n) => [n.exercise_id, n]));

  const grouped: SessionDetail["exercises"] = [];
  const addGroup = (id: string) => {
    let g = grouped.find((x) => x.exerciseId === id);
    if (!g) {
      const e = info.get(id);
      g = { exerciseId: id, name: e?.name ?? "Exercise", type: e?.type ?? "weight_reps", muscleGroup: e?.muscleGroup ?? "full_body", note: noteOf.get(id)?.note ?? "", skipped: noteOf.get(id)?.skipped ?? false, sets: [] };
      grouped.push(g);
    }
    return g;
  };
  for (const s of sets.data) {
    addGroup(s.exercise_id).sets.push({
      id: s.id,
      setNumber: s.set_number,
      reps: s.reps,
      weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
      rpe: s.rpe === null ? null : Number(s.rpe),
      isWarmup: s.is_warmup,
      setType: (["normal", "warmup", "drop", "failure"] as const).find((t) => t === s.set_type) ?? (s.is_warmup ? "warmup" : "normal"),
      durationSeconds: s.duration_seconds,
      distanceM: s.distance_m === null ? null : Number(s.distance_m),
    });
  }
  // An exercise they skipped has no sets but is still part of the story.
  for (const n of notes.data) if (n.skipped || n.note) addGroup(n.exercise_id);

  const statSets: StatSet[] = sets.data.map((s) => ({ exerciseId: s.exercise_id, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), durationSeconds: s.duration_seconds, distanceM: s.distance_m === null ? null : Number(s.distance_m), isWarmup: s.is_warmup }));
  return {
    session,
    exercises: grouped,
    prs: prs.data.map((p) => ({
      id: p.id,
      exerciseId: p.exercise_id,
      name: info.get(p.exercise_id)?.name ?? "Exercise",
      type: p.type,
      value: Number(p.value),
      previousValue: p.previous_value === null ? null : Number(p.previous_value),
      isBaseline: p.is_baseline,
    })),
    totals: sessionTotals(statSets, info),
    elapsedSeconds: session.completed_at ? workoutSeconds(session.started_at, session.completed_at) : null,
    muscles: muscleVolume(statSets, info),
  };
}

// --- the logger ---------------------------------------------------------------------------------------
export interface LoggerExercise {
  key: string;
  exerciseId: string;
  name: string;
  equipment: Enums<"equipment_type">;
  exerciseType: ExerciseType;
  /** One of our twelve broad muscle groups, for the finish screen's graph. */
  muscleGroup: string;
  programExerciseId: string | null;
  targetSets: number;
  targetReps: string;
  targetLoadKg: number | null;
  targetRpe: number | null;
  restSeconds: number | null;
  notes: string;
  /** Exercises sharing a letter are a superset: done in turn, rest after the round. */
  supersetGroup: string | null;
  /** Their best at it before today, per kind of record, for the live "personal best" check. */
  priorBests: Partial<Record<PrType, number>>;
  /** What they wrote about it in this session before, and whether they skipped it. */
  sessionNote: string;
  skipped: boolean;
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
  setType: "normal" | "warmup" | "drop" | "failure";
  durationSeconds: number | null;
  distanceM: number | null;
}

export interface LoggerData {
  /** Exercises this client used most recently (newest first), and the ones they have starred, for the picker. */
  recentExerciseIds: string[];
  favouriteExerciseIds: string[];
  coachName: string;
  /** When this workout began (the clock on the screen counts from here), its description, and whether it is being edited after finishing. */
  startedAt: string;
  description: string;
  completed: boolean;
  /** The workout this one repeats, if any. */
  repeatOfTitle: string | null;
  sessionId: string;
  title: string;
  performedOn: string;
  notes: string;
  exercises: LoggerExercise[];
  saved: SavedSet[];
  catalog: LoggerCatalogEntry[];
}

export interface LoggerCatalogEntry {
  id: string;
  name: string;
  muscle_group: Enums<"muscle_group">;
  equipment: Enums<"equipment_type">;
  exercise_type: ExerciseType;
  aliases: string[];
  source: string;
  popular: boolean;
  cues: string;
  videoUrl: string | null;
}

export async function getLoggerData(supabase: Db, sessionId: string, clientId: string, coachName = "your coach", known?: Tables<"workout_sessions">): Promise<LoggerData | null> {
  // A caller that has already read this client's session row passes it in, which saves a round trip.
  let session = known && known.id === sessionId && known.client_id === clientId ? known : null;
  if (!session) {
    const { data, error } = await supabase.from("workout_sessions").select("*").eq("id", sessionId).eq("client_id", clientId).maybeSingle();
    if (error) throw error;
    session = data;
  }
  if (!session) return null;

  // The exercise library is the slowest read here and nothing below waits on it until the end, so it runs alongside the rest.
  const catalogQ = listExercises(supabase);
  catalogQ.catch(() => {}); // it is awaited further down; this only keeps an early return from leaving its failure unhandled
  const [saved, planned, coachNotes, recentSets, favourites, sessionNotes, repeatSets, repeatSession] = await Promise.all([
    supabase.from("workout_sets").select("exercise_id, position, set_number, reps, weight_kg, rpe, is_warmup, set_type, duration_seconds, distance_m").eq("session_id", sessionId).order("position").order("set_number"),
    session.program_day_id
      ? supabase
          .from("program_exercises")
          .select("id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes, superset_group")
          .eq("day_id", session.program_day_id)
          .order("position")
      : Promise.resolve({ data: [], error: null }),
    // The client's own coach's cues and video links, which win over the library's (row-level security shows only their coach's).
    supabase.from("exercise_coach_notes").select("exercise_id, cues, video_url").limit(2000),
    supabase.from("workout_sets").select("exercise_id").eq("client_id", clientId).order("created_at", { ascending: false }).limit(300),
    supabase.from("exercise_favourites").select("exercise_id").limit(500),
    supabase.from("workout_exercise_notes").select("exercise_id, note, skipped").eq("session_id", sessionId).limit(100),
    // A repeated workout starts from the sets of the one it repeats.
    session.repeat_of && !session.program_day_id ? supabase.from("workout_sets").select("exercise_id, position, set_number, reps, weight_kg, is_warmup").eq("session_id", session.repeat_of).order("position").order("set_number").limit(500) : Promise.resolve({ data: [], error: null }),
    session.repeat_of ? supabase.from("workout_sessions").select("title").eq("id", session.repeat_of).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (saved.error) throw saved.error;
  if (planned.error) throw planned.error;
  if (coachNotes.error) throw coachNotes.error;
  if (recentSets.error) throw recentSets.error;
  if (favourites.error) throw favourites.error;
  if (sessionNotes.error) throw sessionNotes.error;
  if (repeatSets.error) throw repeatSets.error;

  const noteOf = new Map(coachNotes.data.map((n) => [n.exercise_id, n]));
  const savedSets: SavedSet[] = saved.data.map((s) => ({
    exerciseId: s.exercise_id,
    position: s.position,
    setNumber: s.set_number,
    reps: s.reps,
    weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
    rpe: s.rpe === null ? null : Number(s.rpe),
    isWarmup: s.is_warmup,
    setType: (["normal", "warmup", "drop", "failure"] as const).find((t) => t === s.set_type) ?? (s.is_warmup ? "warmup" : "normal"),
    durationSeconds: s.duration_seconds,
    distanceM: s.distance_m === null ? null : Number(s.distance_m),
  }));

  // A repeated workout has no program day: its plan is the earlier workout's exercises, in order, with the same number of sets.
  const repeated = new Map<string, { position: number; sets: number; reps: number[]; weight: number | null }>();
  for (const r of repeatSets.data ?? []) {
    if (r.is_warmup) continue;
    const g = repeated.get(r.exercise_id) ?? { position: r.position, sets: 0, reps: [], weight: null };
    g.sets += 1;
    if (r.reps !== null) g.reps.push(r.reps);
    const w = r.weight_kg === null ? null : Number(r.weight_kg);
    if (w !== null && (g.weight === null || w > g.weight)) g.weight = w;
    repeated.set(r.exercise_id, g);
  }
  const plannedRows = planned.data.length > 0 ? planned.data.map((p) => ({ ...p, superset_group: p.superset_group as string | null })) : [...repeated.entries()].sort((a, b) => a[1].position - b[1].position).map(([exerciseId, g]) => ({
    id: `repeat-${exerciseId}`, position: g.position, exercise_id: exerciseId, sets: Math.max(1, g.sets), reps: g.reps.length ? `${Math.min(...g.reps)}${Math.min(...g.reps) === Math.max(...g.reps) ? "" : `-${Math.max(...g.reps)}`}` : "", target_load_kg: g.weight, target_rpe: null as number | null, rest_seconds: null as number | null, notes: "", superset_group: null as string | null,
  }));
  const noteOfSession = new Map((sessionNotes.data ?? []).map((n) => [n.exercise_id, n]));

  // Exercise ids to look history up for: planned ones plus anything already logged in this session.
  const ids = [...new Set([...plannedRows.map((p) => p.exercise_id), ...savedSets.map((s) => s.exerciseId)])];
  const [catalog, last, ledger] = await Promise.all([
    catalogQ,
    // Rows on screen per exercise: the plan's count, or the three an added lift starts with.
    lastSessionFor(supabase, clientId, ids, sessionId, Object.fromEntries(ids.map((id) => [id, plannedRows.find((p) => p.exercise_id === id)?.sets ?? 3]))),
    ids.length > 0 ? supabase.from("personal_records").select("exercise_id, type, value").eq("client_id", clientId).in("exercise_id", ids).neq("session_id", sessionId).limit(2000) : Promise.resolve({ data: [], error: null }),
  ]);
  if (ledger.error) throw ledger.error;
  const info = new Map(catalog.map((e) => [e.id, e]));
  const cuesFor = (id: string) => noteOf.get(id)?.cues || info.get(id)?.instructions || "";
  const videoFor = (id: string) => noteOf.get(id)?.video_url ?? info.get(id)?.video_url ?? null;
  const bests = foldBests((ledger.data ?? []).map((r) => ({ exercise_id: r.exercise_id, type: r.type as PrType, value: Number(r.value) })));

  const exercises: LoggerExercise[] = plannedRows.map((p) => {
    const e = info.get(p.exercise_id);
    return {
      key: p.id,
      exerciseId: p.exercise_id,
      name: e?.name ?? "Exercise",
      equipment: e?.equipment ?? "other",
      exerciseType: isExerciseType(e?.exercise_type) ? e.exercise_type : "weight_reps",
      muscleGroup: e?.muscle_group ?? "full_body",
      programExerciseId: planned.data.length > 0 ? p.id : null,
      targetSets: p.sets,
      targetReps: p.reps,
      targetLoadKg: p.target_load_kg === null ? null : Number(p.target_load_kg),
      targetRpe: p.target_rpe === null ? null : Number(p.target_rpe),
      restSeconds: p.rest_seconds,
      notes: p.notes,
      supersetGroup: p.superset_group,
      priorBests: bests[p.exercise_id] ?? {},
      sessionNote: noteOfSession.get(p.exercise_id)?.note ?? "",
      skipped: noteOfSession.get(p.exercise_id)?.skipped ?? false,
      cues: cuesFor(p.exercise_id),
      videoUrl: videoFor(p.exercise_id),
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
      exerciseType: isExerciseType(e?.exercise_type) ? e.exercise_type : "weight_reps",
      muscleGroup: e?.muscle_group ?? "full_body",
      programExerciseId: null,
      targetSets: 3,
      targetReps: "",
      targetLoadKg: null,
      targetRpe: null,
      restSeconds: 90,
      notes: "",
      supersetGroup: null,
      priorBests: bests[s.exerciseId] ?? {},
      sessionNote: noteOfSession.get(s.exerciseId)?.note ?? "",
      skipped: noteOfSession.get(s.exerciseId)?.skipped ?? false,
      cues: cuesFor(s.exerciseId),
      videoUrl: videoFor(s.exerciseId),
      last: last[s.exerciseId] ?? null,
    });
  }

  return {
    recentExerciseIds: [...new Set(recentSets.data.map((r) => r.exercise_id))].slice(0, 40),
    favouriteExerciseIds: favourites.data.map((f) => f.exercise_id),
    coachName,
    startedAt: session.started_at,
    description: session.description,
    completed: session.completed_at !== null,
    repeatOfTitle: repeatSession.data?.title ?? null,
    sessionId,
    title: session.title,
    performedOn: session.performed_on,
    notes: session.notes,
    exercises,
    saved: savedSets,
    catalog: catalog.map((e) => ({ id: e.id, name: e.name, muscle_group: e.muscle_group, equipment: e.equipment, exercise_type: e.exercise_type, aliases: e.aliases, source: e.source, popular: e.popular, cues: cuesFor(e.id), videoUrl: videoFor(e.id) })),
  };
}

/**
 * What this person did last time, per exercise: the most recent finished session that included it, whether that session was from
 * a plan or an empty one they started themselves, excluding the one being logged. Each exercise is looked up on its own, so one
 * lift with a long history can never crowd another out of a shared row limit.
 */
export async function lastSessionFor(supabase: Db, clientId: string, exerciseIds: string[], excludeSessionId: string, wanted: Record<string, number> = {}): Promise<Record<string, LastSessionSets>> {
  const ids = [...new Set(exerciseIds)].slice(0, 40);
  if (ids.length === 0) return {};
  const results = await Promise.all(
    ids.map((id) =>
      supabase
        .from("workout_sets")
        .select("exercise_id, session_id, set_number, reps, weight_kg, is_warmup, duration_seconds, distance_m")
        .eq("client_id", clientId)
        .eq("exercise_id", id)
        .neq("session_id", excludeSessionId)
        .order("created_at", { ascending: false })
        .limit(150),
    ),
  );
  const sets = results.flatMap((r) => {
    if (r.error) throw r.error;
    return r.data;
  });
  const sessionIds = [...new Set(sets.map((s) => s.session_id))];
  if (sessionIds.length === 0) return {};
  const { data: sessions, error: sessionError } = await supabase.from("workout_sessions").select("id, performed_on, completed_at").in("id", sessionIds);
  if (sessionError) throw sessionError;
  return pickLastSessions(sets, sessions, wanted);
}

export interface ExerciseHistory {
  last: LastSessionSets | null;
  priorBests: Partial<Record<PrType, number>>;
}

/** Last time and best-so-far for one exercise, for a lift added to a workout on the fly (so it has the same history a planned one does). */
export async function exerciseHistoryFor(supabase: Db, clientId: string, exerciseId: string, excludeSessionId: string, sets = 0): Promise<ExerciseHistory> {
  const [last, ledger] = await Promise.all([
    lastSessionFor(supabase, clientId, [exerciseId], excludeSessionId, { [exerciseId]: sets }),
    supabase.from("personal_records").select("exercise_id, type, value").eq("client_id", clientId).eq("exercise_id", exerciseId).neq("session_id", excludeSessionId).limit(500),
  ]);
  if (ledger.error) throw ledger.error;
  const bests = foldBests(ledger.data.map((r) => ({ exercise_id: r.exercise_id, type: r.type as PrType, value: Number(r.value) })));
  return { last: last[exerciseId] ?? null, priorBests: bests[exerciseId] ?? {} };
}

// --- the client's current plan ------------------------------------------------------------------------
export interface ClientTraining {
  program: { id: string; name: string; startDate: string; weekdays: number[] } | null;
  tree: ProgramTree | null;
  week: WeekStatus | null;
  recent: SessionListItem[];
  /** One row per exercise, newest first, with the heaviest lift and estimated 1RM together. */
  recentPrs: (ExerciseRecord & { exerciseName: string })[];
  /** Name and muscle group of every exercise in the program, for the calendar's heat map and quick edit. */
  exerciseInfo: Record<string, { name: string; muscleGroup: string | null }>;
}

/**
 * Active program + where the client is in it + recent sessions and PRs. Used by both the client's Train tab and the coach's client
 * page. Every database call is a full round trip, so this is two waves: the program, the recent sessions and the latest records
 * start together, then everything that needs the program (its weeks, days and exercises with each exercise's name and muscle
 * group joined on, and the sessions inside it) is read together.
 */
export async function getClientTraining(supabase: Db, clientId: string, today: string): Promise<ClientTraining> {
  const [active, recent, prRows] = await Promise.all([
    supabase.from("programs").select("*").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    listSessions(supabase, clientId, 10),
    supabase
      .from("personal_records")
      .select("exercise_id, type, value, achieved_on, exercise:exercises(name)")
      .eq("client_id", clientId)
      .eq("is_baseline", false)
      .order("achieved_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  if (active.error) throw active.error;
  if (prRows.error) throw prRows.error;

  const names = new Map(prRows.data.map((p) => [p.exercise_id, p.exercise?.name]));
  const grouped = groupRecordsByExercise(prRows.data.map((p) => ({ exerciseId: p.exercise_id, type: p.type, value: Number(p.value), achievedOn: p.achieved_on }))).slice(0, 6);
  const recentPrs = grouped.map((g) => ({ ...g, exerciseName: names.get(g.exerciseId) ?? "Exercise" }));

  const program = active.data;
  if (!program || !program.start_date) {
    return { program: null, tree: null, week: null, recent, recentPrs, exerciseInfo: {} };
  }

  // Sessions inside the current program window, to colour in the week.
  const [weeks, days, exercises, refs] = await Promise.all([
    supabase.from("program_weeks").select("id, position, name").eq("program_id", program.id),
    supabase.from("program_days").select("id, week_id, position, name, notes").eq("program_id", program.id),
    supabase
      .from("program_exercises")
      .select("id, day_id, position, exercise_id, sets, reps, target_load_kg, target_rpe, rest_seconds, notes, superset_group, exercise:exercises(name, muscle_group)")
      .eq("program_id", program.id),
    supabase.from("workout_sessions").select("id, program_day_id, performed_on, completed_at").eq("client_id", clientId).eq("program_id", program.id).gte("performed_on", program.start_date),
  ]);
  if (weeks.error) throw weeks.error;
  if (days.error) throw days.error;
  if (exercises.error) throw exercises.error;
  if (refs.error) throw refs.error;
  const tree = assembleTree(program, weeks.data, days.data, exercises.data);
  const sessionRefs: SessionRef[] = refs.data.map((r) => ({ id: r.id, programDayId: r.program_day_id, performedOn: r.performed_on, completed: r.completed_at !== null }));

  const week = weekStatus({ startDate: program.start_date, weekdays: program.schedule_weekdays, weeks: planWeeks(tree) }, sessionRefs, today);
  const exerciseInfo: ClientTraining["exerciseInfo"] = {};
  for (const e of exercises.data) if (e.exercise) exerciseInfo[e.exercise_id] = { name: e.exercise.name, muscleGroup: e.exercise.muscle_group };
  return {
    program: { id: program.id, name: program.name, startDate: program.start_date, weekdays: program.schedule_weekdays },
    tree,
    week,
    recent,
    recentPrs,
    exerciseInfo,
  };
}

// --- the exercise picker's personal lists --------------------------------------------------------------
export interface PickerContext {
  recentIds: string[];
  favouriteIds: string[];
}

/**
 * What a coach has starred, and what they used in the programs they touched most recently (the picker's "Recent" tab). Read as
 * the coach, so only their own programs and stars come back.
 */
export async function getCoachPickerContext(supabase: Db): Promise<PickerContext> {
  const [favourites, programs] = await Promise.all([
    supabase.from("exercise_favourites").select("exercise_id").limit(500),
    supabase.from("programs").select("id, updated_at").order("updated_at", { ascending: false }).limit(6),
  ]);
  if (favourites.error) throw favourites.error;
  if (programs.error) throw programs.error;
  const rank = new Map(programs.data.map((p, i) => [p.id, i]));
  const { data: used, error } = programs.data.length > 0 ? await supabase.from("program_exercises").select("exercise_id, program_id").in("program_id", programs.data.map((p) => p.id)).limit(400) : { data: [], error: null };
  if (error) throw error;
  const ordered = [...(used ?? [])].sort((a, b) => (rank.get(a.program_id) ?? 99) - (rank.get(b.program_id) ?? 99));
  return { recentIds: [...new Set(ordered.map((u) => u.exercise_id))].slice(0, 40), favouriteIds: favourites.data.map((f) => f.exercise_id) };
}
