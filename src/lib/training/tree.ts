/**
 * The program tree as the builder edits it and the save RPC receives it (weeks > days > exercises).
 * Ids are generated on the client so a whole tree can be saved in one atomic call.
 */
export interface TreeExercise {
  id: string;
  exercise_id: string;
  sets: number;
  reps: string;
  target_load_kg: number | null;
  target_rpe: number | null;
  rest_seconds: number | null;
  notes: string;
  superset_group: string | null;
}

export interface TreeDay {
  id: string;
  name: string;
  notes: string;
  exercises: TreeExercise[];
}

export interface TreeWeek {
  id: string;
  name: string | null;
  days: TreeDay[];
}

export interface ProgramTree {
  id: string;
  name: string;
  description: string;
  schedule_weekdays: number[];
  weeks: TreeWeek[];
}

export const newId = (): string => crypto.randomUUID();

export function emptyDay(n: number): TreeDay {
  return { id: newId(), name: `Day ${n}`, notes: "", exercises: [] };
}

export function emptyWeek(dayCount = 1): TreeWeek {
  return { id: newId(), name: null, days: Array.from({ length: dayCount }, (_, i) => emptyDay(i + 1)) };
}

export function newExercise(exerciseId: string, previous?: TreeExercise): TreeExercise {
  return {
    id: newId(),
    exercise_id: exerciseId,
    sets: previous?.sets ?? 3,
    reps: previous?.reps ?? "8-10",
    target_load_kg: null,
    target_rpe: previous?.target_rpe ?? null,
    rest_seconds: previous?.rest_seconds ?? 90,
    notes: "",
    superset_group: null,
  };
}

/** Deep copy with fresh ids everywhere (used to duplicate a week). */
export function cloneWeek(week: TreeWeek): TreeWeek {
  return {
    id: newId(),
    name: week.name,
    days: week.days.map((d) => ({
      ...d,
      id: newId(),
      exercises: d.exercises.map((e) => ({ ...e, id: newId() })),
    })),
  };
}

/** Move an item within an array by `delta` positions (clamped). Returns a new array. */
export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

interface WeekRow { id: string; position: number; name: string | null }
interface DayRow { id: string; week_id: string; position: number; name: string; notes: string }
interface ExerciseRow {
  id: string; day_id: string; position: number; exercise_id: string; sets: number; reps: string;
  target_load_kg: number | null; target_rpe: number | null; rest_seconds: number | null; notes: string; superset_group: string | null;
}
interface ProgramRow { id: string; name: string; description: string; schedule_weekdays: number[] }

/** Assemble flat database rows into a tree, sorted by position. */
export function assembleTree(program: ProgramRow, weeks: WeekRow[], days: DayRow[], exercises: ExerciseRow[]): ProgramTree {
  const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
  return {
    id: program.id,
    name: program.name,
    description: program.description,
    schedule_weekdays: [...program.schedule_weekdays].sort((a, b) => a - b),
    weeks: [...weeks].sort(byPosition).map((w) => ({
      id: w.id,
      name: w.name,
      days: days
        .filter((d) => d.week_id === w.id)
        .sort(byPosition)
        .map((d) => ({
          id: d.id,
          name: d.name,
          notes: d.notes,
          exercises: exercises
            .filter((e) => e.day_id === d.id)
            .sort(byPosition)
            .map((e) => ({
              id: e.id,
              exercise_id: e.exercise_id,
              sets: e.sets,
              reps: e.reps,
              target_load_kg: e.target_load_kg === null ? null : Number(e.target_load_kg),
              target_rpe: e.target_rpe === null ? null : Number(e.target_rpe),
              rest_seconds: e.rest_seconds,
              notes: e.notes,
              superset_group: e.superset_group,
            })),
        })),
    })),
  };
}

/** Shape used by schedule.ts: just the ids, names and order. */
export function planWeeks(tree: ProgramTree) {
  return tree.weeks.map((w, wi) => ({
    id: w.id,
    position: wi,
    days: w.days.map((d, di) => ({ id: d.id, name: d.name, position: di })),
  }));
}
