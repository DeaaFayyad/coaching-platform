import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { weeklySummary, type DayInput, type WeeklySummary } from "@/lib/nutrition/adherence";
import { resolveDayType, targetsFor, type TargetRow } from "@/lib/nutrition/day-type";
import { rowToEntry, type DiaryEntry } from "@/lib/nutrition/entries";
import { storedItemSchema, type StoredItem } from "@/lib/nutrition/stored-item";
import { dailyTotals, remaining, type DayTotals, type Remaining } from "@/lib/nutrition/totals";
import type { DayType, MealType } from "@/lib/nutrition/types";

type Db = SupabaseClient<Database>;

export const DEFAULT_WATER_TARGET_ML = 2500;

export function rowToTarget(r: Tables<"nutrition_targets">): TargetRow {
  return {
    dayType: r.day_type,
    effectiveFrom: r.effective_from,
    kcal: Number(r.kcal),
    proteinG: Number(r.protein_g),
    carbsG: Number(r.carbs_g),
    fatG: Number(r.fat_g),
    fibreG: r.fibre_g === null ? null : Number(r.fibre_g),
    waterMl: r.water_ml,
  };
}

export async function loadTargetRows(supabase: Db, clientId: string): Promise<TargetRow[]> {
  const { data, error } = await supabase.from("nutrition_targets").select("*").eq("client_id", clientId).order("effective_from", { ascending: false }).limit(200);
  if (error) throw error;
  return data.map(rowToTarget);
}

export interface DayView {
  date: YMD;
  dayType: DayType;
  override: DayType | null;
  targets: TargetRow | null;
  entries: DiaryEntry[];
  totals: DayTotals;
  waterMl: number;
  waterTargetMl: number;
  remaining: Remaining | null;
  /** True when the coach has set both training and rest targets, so a day-type choice is meaningful. */
  canChooseDayType: boolean;
}

/** Everything needed to show or analyse a run of days: entries, water, targets in force and the day type for each. */
export async function getDayViews(supabase: Db, clientId: string, from: YMD, to: YMD): Promise<DayView[]> {
  const [entries, logs, targetRows, program, sessions] = await Promise.all([
    supabase.from("food_log_entries").select("*").eq("client_id", clientId).gte("log_date", from).lte("log_date", to).order("created_at").limit(5000),
    supabase.from("daily_logs").select("log_date, day_type_override, water_ml").eq("client_id", clientId).gte("log_date", from).lte("log_date", to),
    loadTargetRows(supabase, clientId),
    supabase.from("programs").select("schedule_weekdays").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    supabase.from("workout_sessions").select("performed_on").eq("client_id", clientId).not("completed_at", "is", null).gte("performed_on", from).lte("performed_on", to),
  ]);
  if (entries.error) throw entries.error;
  if (logs.error) throw logs.error;
  if (program.error) throw program.error;
  if (sessions.error) throw sessions.error;

  const logByDate = new Map(logs.data.map((l) => [l.log_date, l]));
  const trained = new Set(sessions.data.map((s) => s.performed_on));
  const weekdays = program.data?.schedule_weekdays ?? [];
  const availableTypes = [...new Set(targetRows.map((r) => r.dayType))];

  const days: DayView[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const log = logByDate.get(date);
    const override = (log?.day_type_override ?? null) as DayType | null;
    const dayType = resolveDayType({ override, scheduledWeekdays: weekdays, date, hasSession: trained.has(date), availableTypes: availableTypes.length ? availableTypes : ["training", "rest"] });
    const targets = targetsFor(targetRows, dayType, date);
    const dayEntries = entries.data.filter((e) => e.log_date === date).map(rowToEntry);
    const totals = dailyTotals(dayEntries.map((e) => ({ meal: e.meal, ...e.nutrients })));
    days.push({
      date,
      dayType,
      override,
      targets,
      entries: dayEntries,
      totals,
      waterMl: log?.water_ml ?? 0,
      waterTargetMl: targets?.waterMl ?? DEFAULT_WATER_TARGET_ML,
      remaining: targets ? remaining(targets, totals.total) : null,
      canChooseDayType: availableTypes.length === 2,
    });
  }
  return days;
}

export async function getDayView(supabase: Db, clientId: string, date: YMD): Promise<DayView> {
  return (await getDayViews(supabase, clientId, date, date))[0];
}

export interface WeekView {
  weekStart: YMD;
  days: DayView[];
  summary: WeeklySummary;
}

export async function getWeekView(supabase: Db, clientId: string, weekStart: YMD): Promise<WeekView> {
  const days = await getDayViews(supabase, clientId, weekStart, addDays(weekStart, 6));
  const inputs: DayInput[] = days.map((d) => ({ date: d.date, entryCount: d.entries.length, total: d.totals.total, targets: d.targets }));
  return { weekStart, days, summary: weeklySummary(inputs) };
}

// --- quick-pick lists for the add-food flow --------------------------------------------------------------
export interface QuickPick {
  provider: "custom" | "placeholder";
  providerFoodId: string;
  name: string;
  brand: string | null;
  quantity: number;
  unit: Tables<"food_log_entries">["unit"];
  kcal: number;
}

/** Foods the client logged lately, newest first, de-duplicated, with the amount they used last time. */
export async function listRecents(supabase: Db, clientId: string, limit = 15): Promise<QuickPick[]> {
  const { data, error } = await supabase
    .from("food_log_entries")
    .select("provider, provider_food_id, name, brand, quantity, unit, kcal")
    .eq("client_id", clientId)
    .eq("is_quick_add", false)
    .not("provider_food_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(150);
  if (error) throw error;
  const seen = new Set<string>();
  const out: QuickPick[] = [];
  for (const r of data) {
    if ((r.provider !== "custom" && r.provider !== "placeholder") || !r.provider_food_id) continue;
    const key = `${r.provider}:${r.provider_food_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ provider: r.provider, providerFoodId: r.provider_food_id, name: r.name, brand: r.brand, quantity: Number(r.quantity), unit: r.unit, kcal: Number(r.kcal) });
    if (out.length >= limit) break;
  }
  return out;
}

export async function listFavourites(supabase: Db, clientId: string): Promise<QuickPick[]> {
  const { data, error } = await supabase.from("favourite_foods").select("provider, provider_food_id, name, brand, quantity, unit").eq("client_id", clientId).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data
    .filter((r) => r.provider === "custom" || r.provider === "placeholder")
    .map((r) => ({ provider: r.provider as "custom" | "placeholder", providerFoodId: r.provider_food_id, name: r.name, brand: r.brand, quantity: Number(r.quantity), unit: r.unit, kcal: 0 }));
}

export interface SavedMealView {
  id: string;
  name: string;
  items: StoredItem[];
  kcal: number;
}

/** Items read back from jsonb: invalid ones are dropped rather than trusted, and each keeps (or gets) an id. */
function parseItemsWithIds(json: unknown): (StoredItem & { id: string })[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const base = storedItemSchema.safeParse(x);
    if (!base.success) return [];
    const id = typeof (x as { id?: unknown })?.id === "string" ? (x as { id: string }).id : crypto.randomUUID();
    return [{ ...(base.data as StoredItem), id }];
  });
}

function parseItems(json: unknown): StoredItem[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x) => {
    const r = storedItemSchema.safeParse(x);
    return r.success ? [r.data as StoredItem] : [];
  });
}

export async function listSavedMeals(supabase: Db, clientId: string): Promise<SavedMealView[]> {
  const { data, error } = await supabase.from("saved_meals").select("id, name, items").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return data.map((m) => {
    const items = parseItems(m.items);
    return { id: m.id, name: m.name, items, kcal: Math.round(items.reduce((a, i) => a + i.kcal, 0)) };
  });
}

// --- coach: foods, recipes, plans ------------------------------------------------------------------------
export interface FoodRow extends Tables<"foods"> {
  creatorIsClient: boolean;
}

export async function listFoods(supabase: Db, coachId: string): Promise<FoodRow[]> {
  const { data, error } = await supabase.from("foods").select("*").order("created_at", { ascending: false }).limit(1000);
  if (error) throw error;
  return data.map((f) => ({ ...f, creatorIsClient: f.created_by !== null && f.created_by !== coachId }));
}

export interface RecipeView {
  id: string;
  name: string;
  servings: number;
  notes: string;
  items: (StoredItem & { id: string })[];
  updated_at: string;
}

export function rowToRecipe(r: Tables<"recipes">): RecipeView {
  return { id: r.id, name: r.name, servings: Number(r.servings), notes: r.notes, items: parseItemsWithIds(r.items), updated_at: r.updated_at };
}

export async function listRecipes(supabase: Db): Promise<RecipeView[]> {
  const { data, error } = await supabase.from("recipes").select("*").order("updated_at", { ascending: false }).limit(500);
  if (error) throw error;
  return data.map(rowToRecipe);
}

export interface PlanMeal {
  id: string;
  name: string;
  items: (StoredItem & { id: string })[];
}
export interface PlanDay {
  id: string;
  name: string;
  day_type: DayType | null;
  meals: PlanMeal[];
}
export interface PlanView {
  plan: Tables<"meal_plans">;
  days: PlanDay[];
}

function parseMeals(json: unknown): PlanMeal[] {
  if (!Array.isArray(json)) return [];
  return json.map((m) => {
    const meal = m as { id?: unknown; name?: unknown; items?: unknown };
    return {
      id: typeof meal.id === "string" ? meal.id : crypto.randomUUID(),
      name: typeof meal.name === "string" ? meal.name : "Meal",
      items: parseItemsWithIds(meal.items),
    };
  });
}

export async function getPlan(supabase: Db, planId: string): Promise<PlanView | null> {
  const { data: plan, error } = await supabase.from("meal_plans").select("*").eq("id", planId).maybeSingle();
  if (error) throw error;
  if (!plan) return null;
  const { data: days, error: dayError } = await supabase.from("meal_plan_days").select("*").eq("plan_id", planId).order("position");
  if (dayError) throw dayError;
  return { plan, days: days.map((d) => ({ id: d.id, name: d.name, day_type: d.day_type, meals: parseMeals(d.meals) })) };
}

export interface PlanListItem {
  id: string;
  name: string;
  is_template: boolean;
  status: Tables<"meal_plans">["status"];
  client_id: string | null;
  client_name: string | null;
  updated_at: string;
}

export async function listPlans(supabase: Db): Promise<PlanListItem[]> {
  const [plans, clients] = await Promise.all([
    supabase.from("meal_plans").select("id, name, is_template, status, client_id, updated_at").order("updated_at", { ascending: false }).limit(1000),
    supabase.from("clients").select("id, full_name").limit(2000),
  ]);
  if (plans.error) throw plans.error;
  if (clients.error) throw clients.error;
  const names = new Map(clients.data.map((c) => [c.id, c.full_name]));
  return plans.data.map((p) => ({ ...p, client_name: p.client_id ? (names.get(p.client_id) ?? null) : null }));
}

/** The client's active plan, if any. */
export async function getActivePlan(supabase: Db, clientId: string): Promise<PlanView | null> {
  const { data, error } = await supabase.from("meal_plans").select("id").eq("client_id", clientId).eq("status", "active").maybeSingle();
  if (error) throw error;
  return data ? getPlan(supabase, data.id) : null;
}

export const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner", "snacks"];
