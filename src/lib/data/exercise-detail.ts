import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { parseVideoLink, type VideoLink } from "@/lib/exercises/video";
import { formatDistance, formatDuration, isExerciseType, setVolumeKg, type ExerciseType } from "@/lib/training/exercise-types";
import { describeRecord, estimate1RM, groupRecordsByExercise, type ExerciseRecord, type PrType } from "@/lib/training/pr";
import { summariseLast } from "@/lib/training/last-session";

type Db = SupabaseClient<Database>;

export interface ExerciseDetail {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  equipmentDetail: string | null;
  exerciseType: ExerciseType;
  level: string | null;
  category: string | null;
  force: string | null;
  mechanic: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  steps: string[];
  /** Public addresses of our own copies of the pictures; empty until pictures have been imported. */
  images: string[];
  /** Where it came from, shown at the bottom of the sheet. */
  source: { label: string; license: string | null };
  /** The coach's cues for it (their own note, else the library's), and their demo-video link. */
  cues: string;
  video: VideoLink | null;
  /** The viewer's own note, for a coach to edit. */
  myNote: { cues: string; videoUrl: string } | null;
  isFavourite: boolean;
  /** The person's own sessions with it, newest first. */
  history: { date: string; summary: string; best: string | null }[];
  records: { summary: string; record: ExerciseRecord } | null;
  /** Estimated 1RM per session, oldest first, for the trend line (strength exercises only). */
  est1rm: { date: string; value: number }[];
}

const SOURCE_LABEL: Record<string, string> = { builtin: "Built-in library", "free-exercise-db": "Open exercise library (free-exercise-db)", coach: "Added by your coach" };

/**
 * Everything the exercise sheet shows. Read with the caller's own session, so what they see of a client's history is exactly
 * what the database lets them: a client their own, a coach their own clients'.
 */
export async function loadExerciseDetail(db: Db, p: { exerciseId: string; profileId: string; clientId: string | null; isCoach: boolean }): Promise<ExerciseDetail | null> {
  const { data: e, error } = await db.from("exercises").select("*").eq("id", p.exerciseId).maybeSingle();
  if (error) throw error;
  if (!e) return null;

  const [notes, fav, sets, records] = await Promise.all([
    db.from("exercise_coach_notes").select("coach_id, cues, video_url").eq("exercise_id", p.exerciseId).limit(5),
    db.from("exercise_favourites").select("exercise_id").eq("exercise_id", p.exerciseId).eq("profile_id", p.profileId).maybeSingle(),
    p.clientId ? db.from("workout_sets").select("session_id, set_number, reps, weight_kg, is_warmup, duration_seconds, distance_m, created_at").eq("client_id", p.clientId).eq("exercise_id", p.exerciseId).order("created_at", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
    p.clientId ? db.from("personal_records").select("exercise_id, type, value, achieved_on").eq("client_id", p.clientId).eq("exercise_id", p.exerciseId).eq("is_baseline", false).order("achieved_on", { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null }),
  ]);
  for (const r of [notes, fav, sets, records]) if (r.error) throw r.error;
  const setRows = sets.data ?? [];
  const recordRows = records.data ?? [];
  const noteRows = notes.data ?? [];

  const sessionIds = [...new Set(setRows.map((s) => s.session_id))];
  const { data: sessions, error: sessionError } = sessionIds.length > 0 ? await db.from("workout_sessions").select("id, performed_on, completed_at").in("id", sessionIds) : { data: [], error: null };
  if (sessionError) throw sessionError;
  const sessionOf = new Map((sessions ?? []).filter((s) => s.completed_at !== null).map((s) => [s.id, s]));

  const type: ExerciseType = isExerciseType(e.exercise_type) ? e.exercise_type : "weight_reps";
  const bySession = new Map<string, typeof setRows>();
  for (const s of setRows) if (sessionOf.has(s.session_id)) bySession.set(s.session_id, [...(bySession.get(s.session_id) ?? []), s]);

  const rows = [...bySession.entries()]
    .map(([id, list]) => ({ date: sessionOf.get(id)!.performed_on, list: [...list].sort((a, b) => a.set_number - b.set_number) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const history = rows.slice(0, 8).map(({ date, list }) => {
    const work = list.filter((s) => !s.is_warmup);
    const values = work.map((s) => ({ weightKg: s.weight_kg === null ? null : Number(s.weight_kg), reps: s.reps, durationSeconds: s.duration_seconds, distanceM: s.distance_m === null ? null : Number(s.distance_m) }));
    const summary = summariseLast({ performedOn: date, sets: list.map((s) => ({ setNumber: s.set_number, reps: s.reps, weightKg: s.weight_kg === null ? null : Number(s.weight_kg), isWarmup: s.is_warmup, durationSeconds: s.duration_seconds, distanceM: s.distance_m === null ? null : Number(s.distance_m) })) }, type);
    const bestVolume = Math.max(0, ...values.map((v) => setVolumeKg(type, { weightKg: v.weightKg, reps: v.reps, durationSeconds: v.durationSeconds, distanceM: v.distanceM })));
    const longest = Math.max(0, ...values.map((v) => v.durationSeconds ?? 0));
    const furthest = Math.max(0, ...values.map((v) => v.distanceM ?? 0));
    const best = bestVolume > 0 ? `Best set ${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(bestVolume)} kg lifted` : furthest > 0 ? `Furthest ${formatDistance(furthest)}` : longest > 0 ? `Longest ${formatDuration(longest)}` : null;
    return { date, summary: summary || "Logged", best };
  });

  const est1rm = [...rows]
    .reverse()
    .map(({ date, list }) => ({ date, value: Math.max(0, ...list.filter((s) => !s.is_warmup && s.weight_kg !== null && s.reps !== null).map((s) => estimate1RM(Number(s.weight_kg), s.reps as number) ?? 0)) }))
    .filter((p) => p.value > 0)
    .slice(-12);

  const grouped = groupRecordsByExercise(recordRows.map((r) => ({ exerciseId: r.exercise_id, type: r.type as PrType, value: Number(r.value), achievedOn: r.achieved_on })))[0];
  // The viewer's coach's note: a coach their own; a client the one note row they can see.
  const note = noteRows[0];
  const mine = p.isCoach ? (noteRows.find((n) => n.coach_id === p.profileId) ?? null) : null;

  const images = (e.images ?? []).slice(0, 6).map((path) => db.storage.from("exercise-images").getPublicUrl(path).data.publicUrl);

  return {
    id: e.id,
    name: e.name,
    muscleGroup: e.muscle_group,
    equipment: e.equipment,
    equipmentDetail: e.equipment_detail,
    exerciseType: type,
    level: e.level,
    category: e.category,
    force: e.force,
    mechanic: e.mechanic,
    primaryMuscles: e.primary_muscles,
    secondaryMuscles: e.secondary_muscles,
    steps: e.steps,
    images,
    source: { label: SOURCE_LABEL[e.source] ?? e.source, license: e.license },
    cues: note?.cues || e.instructions || "",
    video: parseVideoLink(note?.video_url ?? e.video_url),
    myNote: p.isCoach ? { cues: mine?.cues ?? "", videoUrl: mine?.video_url ?? "" } : null,
    isFavourite: fav.data !== null,
    history,
    records: grouped ? { summary: describeRecord(grouped), record: grouped } : null,
    est1rm,
  };
}
