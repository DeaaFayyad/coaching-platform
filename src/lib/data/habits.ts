import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { completionGrid, daysMetLastSeven, habitWeeks, type GridDay, type HabitDef, type HabitLogPoint } from "@/lib/habits/streak";
import { streakFrom } from "@/lib/stats/consistency";
import { DEFAULT_WATER_TARGET_ML, loadTargetRows } from "./nutrition";
import { targetsFor } from "@/lib/nutrition/day-type";

type Db = SupabaseClient<Database>;

export interface HabitView {
  /** The built-in water habit has the id "water" and is edited through the food diary. */
  id: string;
  name: string;
  kind: Enums<"habit_kind"> | "water_ml";
  target: number | null;
  unit: string | null;
  active: boolean;
  builtIn: boolean;
  today: number | null;
  /** Days the habit was met in the last seven. */
  daysMet: number;
  /** Good weeks in a row (one short week in four is forgiven). Only ever shown as an achievement. */
  weeks: number;
  grid: GridDay[];
}

/** A client's habits with today's value, streaks and a 7-day strip. Water comes from the food diary (D-070). */
export async function getHabits(supabase: Db, clientId: string, today: YMD): Promise<HabitView[]> {
  const since = addDays(today, -89);
  const [habits, logs, water, targets] = await Promise.all([
    supabase.from("habits").select("*").eq("client_id", clientId).order("position").order("created_at").limit(50),
    supabase.from("habit_logs").select("habit_id, log_date, value").eq("client_id", clientId).gte("log_date", since).limit(5000),
    supabase.from("daily_logs").select("log_date, water_ml").eq("client_id", clientId).gte("log_date", since).limit(500),
    loadTargetRows(supabase, clientId),
  ]);
  if (habits.error) throw habits.error;
  if (logs.error) throw logs.error;
  if (water.error) throw water.error;

  const build = (def: HabitDef, points: HabitLogPoint[]) => ({
    today: points.find((p) => p.date === today)?.value ?? null,
    daysMet: daysMetLastSeven(points, def, today),
    weeks: streakFrom(habitWeeks(points, def, today)).weeks,
    grid: completionGrid(points, def, today, 7),
  });

  const views: HabitView[] = habits.data.map((h) => {
    const def: HabitDef = { kind: h.kind, target: h.target === null ? null : Number(h.target) };
    const points = logs.data.filter((l) => l.habit_id === h.id).map((l) => ({ date: l.log_date, value: Number(l.value) }));
    return { id: h.id, name: h.name, kind: h.kind, target: def.target, unit: h.unit, active: h.active, builtIn: false, ...build(def, points) };
  });

  const waterTarget = targetsFor(targets, "training", today)?.waterMl ?? DEFAULT_WATER_TARGET_ML;
  const waterDef: HabitDef = { kind: "water_ml", target: waterTarget };
  const waterPoints = water.data.filter((w) => w.water_ml > 0).map((w) => ({ date: w.log_date, value: w.water_ml }));
  views.unshift({ id: "water", name: "Water", kind: "water_ml", target: waterTarget, unit: "mL", active: true, builtIn: true, ...build(waterDef, waterPoints) });
  return views;
}
