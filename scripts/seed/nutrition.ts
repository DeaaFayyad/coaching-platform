/**
 * Phase 3 demo data: custom foods and a recipe, a meal plan, per-client targets, about six weeks of food
 * diaries, water, weigh-ins, measurements and habits, all shaped by each client's archetype. Deterministic.
 *
 * The slipping clients are the point: Olivia logs less and eats well over target; Noah stops logging food
 * two weeks ago. Ben's weight is flat (a plateau despite good adherence); Mia and Liam are progressing.
 */
import { createHash } from "node:crypto";
import type { TablesInsert } from "../../src/lib/db/types";
import { addDays, daysBetween, weekdayMon0, type YMD } from "../../src/lib/format/au";
import { portionQuantity } from "../../src/lib/nutrition/portions";
import { PLACEHOLDER_FOODS } from "../../src/lib/nutrition/providers/placeholder-data";
import { placeholderToItem } from "../../src/lib/nutrition/providers/placeholder";
import { entryInsertFromStored, storedItemFromFood, type StoredItem } from "../../src/lib/nutrition/stored-item";
import type { Archetype, IdentityResult } from "./identity";
import { weekdaysFor } from "./training";
import { bulkInsert, wipeWhere } from "./db";
import { rng, type SeedContext } from "./types";

export const stableId = (...parts: (string | number)[]): string => {
  const h = createHash("sha1").update(["nutrition", ...parts].join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const food = (id: string) => {
  const p = PLACEHOLDER_FOODS.find((f) => f.id === id);
  if (!p) throw new Error(`Seed: placeholder food "${id}" not found`);
  return placeholderToItem(p);
};
/** Foods that were once logged as a number of "pieces". Their menu quantity is a COUNT of the first named portion. */
const COUNTED = new Set(["egg-whole", "bread-wholemeal-slice", "wheat-biscuit-cereal", "banana", "apple", "whey-protein-scoop", "protein-bar"]);
const stored = (id: string, quantity: number): StoredItem => {
  const item = food(id);
  const portion = COUNTED.has(id) ? item.portions[0] : undefined;
  return portion ? storedItemFromFood(item, portionQuantity(portion, quantity), { label: portion.label, count: quantity }) : storedItemFromFood(item, quantity);
};

// --- daily menus (placeholder foods), scaled per meal to hit a calorie goal ------------------------------
type Meal = "breakfast" | "lunch" | "dinner" | "snacks";
type MenuItem = [id: string, quantity: number];
const MENUS: Record<Meal, MenuItem[][]> = {
  breakfast: [
    [["rolled-oats", 60], ["milk-full-cream", 200], ["banana", 1], ["whey-protein-scoop", 1]],
    [["egg-whole", 3], ["bread-wholemeal-slice", 2], ["avocado", 50]],
    [["greek-yoghurt-0", 200], ["blueberries", 80], ["almonds", 20]],
  ],
  lunch: [
    [["chicken-breast", 150], ["white-rice-cooked", 200], ["broccoli-cooked", 100], ["olive-oil", 10]],
    [["tuna-springwater", 110], ["pasta-cooked", 200], ["tomato", 100], ["olive-oil", 8]],
    [["beef-mince-lean", 140], ["brown-rice-cooked", 180], ["spinach-raw", 60]],
  ],
  dinner: [
    [["salmon", 150], ["sweet-potato-baked", 250], ["spinach-raw", 60]],
    [["kangaroo-fillet", 160], ["potato-boiled", 250], ["carrot-raw", 100], ["olive-oil", 8]],
    [["barramundi", 170], ["white-rice-cooked", 180], ["pumpkin-roasted", 150]],
  ],
  snacks: [
    [["apple", 1], ["almonds", 25]],
    [["protein-bar", 1], ["banana", 1]],
    [["greek-yoghurt-0", 170], ["dark-chocolate-70", 15]],
  ],
};
const SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snacks: 0.15 };

const roundQty = (id: string, q: number) => (COUNTED.has(id) ? Math.max(0.5, Math.round(q * 2) / 2) : Math.max(5, Math.round(q / 5) * 5));

function buildMeal(meal: Meal, variant: number, goalKcal: number): StoredItem[] {
  const base = MENUS[meal][variant % MENUS[meal].length];
  const baseKcal = base.reduce((a, [id, q]) => a + stored(id, q).kcal, 0);
  const f = Math.min(2.4, Math.max(0.4, goalKcal / baseKcal));
  return base.map(([id, q]) => stored(id, roundQty(id, q * f)));
}

// --- client profiles ------------------------------------------------------------------------------------------
interface Profile {
  kcal: [training: number, rest: number];
  protein: number;
  startKg: number;
  /** kg per week while progressing (negative = losing). */
  weeklyKg: number;
}
const PROFILES: Record<string, Profile> = {
  mia: { kcal: [1950, 1750], protein: 140, startKg: 72.4, weeklyKg: -0.4 },
  liam: { kcal: [3200, 2900], protein: 200, startKg: 78.0, weeklyKg: 0.25 },
  priya: { kcal: [2100, 2000], protein: 130, startKg: 62.5, weeklyKg: -0.05 },
  jack: { kcal: [2800, 2500], protein: 160, startKg: 74.2, weeklyKg: -0.05 },
  chloe: { kcal: [1700, 1600], protein: 110, startKg: 78.5, weeklyKg: -0.45 },
  ben: { kcal: [2400, 2200], protein: 190, startKg: 93.1, weeklyKg: 0 },
  olivia: { kcal: [1750, 1650], protein: 130, startKg: 75.8, weeklyKg: 0.15 },
  noah: { kcal: [3100, 2800], protein: 180, startKg: 71.6, weeklyKg: -0.05 },
};

const gaussian = (rand: () => number) => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Probability the client logs food on a given day, by archetype and weeks ago (0 = this week). */
function loggingProbability(archetype: Archetype, slug: string, weeksAgo: number, daysAgo: number): number {
  if (slug === "noah") return daysAgo < 14 ? 0 : 0.9; // stopped logging two weeks ago
  if (slug === "olivia") return [0.2, 0.4, 0.6, 0.85, 0.9, 0.9, 0.9][Math.min(weeksAgo, 6)];
  return { consistent: 0.97, steady: 0.82, new: 0.9, plateau: 0.97, slipping: 0.9 }[archetype];
}

/** How far over/under target the client eats on a day, as a multiplier. */
function intakeFactor(archetype: Archetype, slug: string, weeksAgo: number, rand: () => number): number {
  const noise = gaussian(rand);
  if (slug === "olivia") return clamp(1 + (0.28 * Math.max(0, 4 - weeksAgo)) / 4 + noise * 0.05, 0.8, 1.5);
  if (slug === "noah") return clamp(1 - (0.2 * Math.max(0, 5 - weeksAgo)) / 5 + noise * 0.05, 0.6, 1.2);
  const sd = { consistent: 0.04, steady: 0.1, new: 0.08, plateau: 0.03, slipping: 0.1 }[archetype];
  return clamp(1 + noise * sd, 0.7, 1.35);
}

export interface ClientNutritionRows {
  slug: string;
  clientId: string;
  targets: TablesInsert<"nutrition_targets">[];
  entries: TablesInsert<"food_log_entries">[];
  dailyLogs: TablesInsert<"daily_logs">[];
  favourites: TablesInsert<"favourite_foods">[];
  savedMeals: TablesInsert<"saved_meals">[];
  metrics: TablesInsert<"body_metrics">[];
  habits: TablesInsert<"habits">[];
  habitLogs: TablesInsert<"habit_logs">[];
}

export interface NutritionData {
  foods: TablesInsert<"foods">[];
  recipes: TablesInsert<"recipes">[];
  plans: TablesInsert<"meal_plans">[];
  planDays: TablesInsert<"meal_plan_days">[];
  clients: ClientNutritionRows[];
}

export interface NutritionInput {
  coachId: string;
  today: YMD;
  clients: IdentityResult["clients"];
}

const targetRow = (clientId: string, dayType: "training" | "rest", kcal: number, protein: number, effective: YMD): TablesInsert<"nutrition_targets"> => {
  const fat = Math.round((kcal * 0.27) / 9);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { client_id: clientId, day_type: dayType, kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, fibre_g: 30, water_ml: 3000, effective_from: effective };
};

const withIds = (items: StoredItem[], prefix: string) => items.map((it, i) => ({ ...it, id: stableId(prefix, i, it.name) }));

/** Pure: everything the nutrition/progress/habits seed writes. Unit-tested against the real schema. */
export function buildNutritionData(input: NutritionInput): NutritionData {
  const { coachId, today } = input;

  // --- coach's own foods, recipe and a plan template --------------------------------------------------------------
  const clientFoodAuthor = input.clients.priya?.profileId;
  const foods: TablesInsert<"foods">[] = [
    { id: stableId("food", "pancakes"), owner_coach_id: coachId, created_by: coachId, name: "Hayes high-protein pancakes", brand: "Hayes Coaching", serving_size: 60, serving_unit: "g", portions: [{ label: "pancake", amount: 60 }], kcal: 320, protein_g: 28, carbs_g: 36, fat_g: 7, fibre_g: 4, source: "coach", verified: true },
    { id: stableId("food", "bowl"), owner_coach_id: coachId, created_by: coachId, name: "Chicken burrito bowl (350 g)", serving_size: 350, serving_unit: "g", portions: [{ label: "bowl", amount: 350 }], kcal: 520, protein_g: 42, carbs_g: 55, fat_g: 14, fibre_g: 9, source: "coach", verified: true },
    { id: stableId("food", "shake"), owner_coach_id: coachId, created_by: coachId, name: "Recovery shake", serving_size: 400, serving_unit: "mL", portions: [{ label: "shake", amount: 400 }], kcal: 280, protein_g: 35, carbs_g: 24, fat_g: 4, source: "coach", verified: false },
  ];
  if (clientFoodAuthor) {
    foods.push({ id: stableId("food", "soup"), owner_coach_id: coachId, created_by: clientFoodAuthor, name: "Mum's lentil soup", serving_size: 300, serving_unit: "mL", kcal: 210, protein_g: 14, carbs_g: 30, fat_g: 4, fibre_g: 11, source: "client", verified: false });
  }

  const oatsRecipe = [stored("rolled-oats", 80), stored("greek-yoghurt-0", 200), stored("milk-full-cream", 150), stored("blueberries", 60), stored("whey-protein-scoop", 1)];
  const recipes: TablesInsert<"recipes">[] = [
    { id: stableId("recipe", "oats"), coach_id: coachId, name: "High-protein overnight oats", servings: 2, notes: "Mix everything the night before and keep it in the fridge.", items: withIds(oatsRecipe, "recipe-oats") as never },
  ];

  const planMeals = (breakfastScale: number) =>
    (["breakfast", "lunch", "dinner", "snacks"] as const).map((meal, i) => ({
      id: stableId("plan-meal", meal, breakfastScale),
      name: meal[0].toUpperCase() + meal.slice(1),
      items: withIds(buildMeal(meal, i, 2400 * SHARE[meal] * breakfastScale), `plan-${meal}-${breakfastScale}`),
    }));
  const templateId = stableId("plan", "template");
  const plans: TablesInsert<"meal_plans">[] = [{ id: templateId, coach_id: coachId, is_template: true, name: "2,400 kcal performance plan", notes: "Swap meals freely within the same slot. Hydrate well." }];
  const planDays: TablesInsert<"meal_plan_days">[] = [
    { id: stableId("plan-day", templateId, 0), plan_id: templateId, position: 0, name: "Training day", day_type: "training", meals: planMeals(1.05) as never },
    { id: stableId("plan-day", templateId, 1), plan_id: templateId, position: 1, name: "Rest day", day_type: "rest", meals: planMeals(0.9) as never },
  ];
  for (const slug of ["mia", "ben"]) {
    const info = input.clients[slug];
    if (!info) continue;
    const id = stableId("plan", "client", slug);
    plans.push({ id, coach_id: coachId, client_id: info.clientId, is_template: false, name: "2,400 kcal performance plan", notes: "Swap meals freely within the same slot. Hydrate well.", source_plan_id: templateId });
    planDays.push(
      { id: stableId("plan-day", id, 0), plan_id: id, position: 0, name: "Training day", day_type: "training", meals: planMeals(1.05) as never },
      { id: stableId("plan-day", id, 1), plan_id: id, position: 1, name: "Rest day", day_type: "rest", meals: planMeals(0.9) as never },
    );
  }

  // --- per client ------------------------------------------------------------------------------------------------
  const clients: ClientNutritionRows[] = [];
  for (const [slug, info] of Object.entries(input.clients)) {
    const profile = PROFILES[slug];
    if (!profile) continue;
    const rand = rng([...slug].reduce((a, c) => a * 37 + c.charCodeAt(0), 11));
    const weekdays = weekdaysFor(slug);
    const history = info.archetype === "new" ? 10 : 42;
    const firstDay = addDays(today, -(history - 1));
    const effective = addDays(today, -history);

    const rows: ClientNutritionRows = { slug, clientId: info.clientId, targets: [], entries: [], dailyLogs: [], favourites: [], savedMeals: [], metrics: [], habits: [], habitLogs: [] };
    rows.targets.push(targetRow(info.clientId, "training", profile.kcal[0], profile.protein, effective), targetRow(info.clientId, "rest", profile.kcal[1], profile.protein, effective));

    // Habits: steps, sleep, and a tick-box.
    const habitIds = { steps: stableId("habit", slug, "steps"), sleep: stableId("habit", slug, "sleep"), stretch: stableId("habit", slug, "stretch") };
    rows.habits.push(
      { id: habitIds.steps, client_id: info.clientId, name: "Daily steps", kind: "steps", target: 10000, unit: "steps", position: 0 },
      { id: habitIds.sleep, client_id: info.clientId, name: "Sleep", kind: "sleep_hours", target: 8, unit: "h", position: 1 },
      { id: habitIds.stretch, client_id: info.clientId, name: "Mobility", kind: "custom_check", target: null, unit: null, position: 2 },
    );

    let weight = profile.startKg;
    for (let d = 0; d < history; d++) {
      const date = addDays(firstDay, d);
      const daysAgo = daysBetween(date, today);
      const weeksAgo = Math.floor(daysAgo / 7);
      const trained = weekdays.includes(weekdayMon0(date));
      const goal = profile.kcal[trained ? 0 : 1];
      const slipping = info.archetype === "slipping";

      // Food diary.
      if (rand() < loggingProbability(info.archetype, slug, weeksAgo, daysAgo)) {
        const factor = intakeFactor(info.archetype, slug, weeksAgo, rand);
        (["breakfast", "lunch", "dinner", "snacks"] as const).forEach((meal, mi) => {
          // Consistent and plateaued clients eat to plan; everyone else sometimes skips the snack.
          const skipsSnacks = info.archetype === "consistent" || info.archetype === "plateau" ? 0.03 : 0.2;
          if (meal === "snacks" && rand() < skipsSnacks) return;
          for (const item of buildMeal(meal, d + mi, goal * SHARE[meal] * factor)) {
            rows.entries.push(entryInsertFromStored(item, { clientId: info.clientId, date, meal }));
          }
        });
        rows.dailyLogs.push({ client_id: info.clientId, log_date: date, water_ml: Math.round(clamp(2600 + gaussian(rand) * 500 - (slipping ? weeksAgo < 3 ? 900 : 0 : 0), 500, 4200) / 250) * 250 });
      }

      // Weight and the occasional measurement.
      const trendKg = (profile.weeklyKg / 7) * (slipping && slug === "olivia" ? Math.max(0, 28 - daysAgo) / 28 : 1);
      weight += trendKg;
      const weighProb = slipping ? (daysAgo < 10 ? 0.15 : 0.6) : info.archetype === "steady" ? 0.55 : 0.85;
      if (rand() < weighProb) {
        const row: TablesInsert<"body_metrics"> = { client_id: info.clientId, measured_on: date, weight_kg: Math.round((weight + gaussian(rand) * 0.45) * 10) / 10 };
        if (d % 14 === 0) {
          row.waist_cm = Math.round((profile.startKg - 8 + (weight - profile.startKg) * 0.9) * 10) / 10 + 14;
          row.body_fat_pct = Math.round((20 + (weight - profile.startKg) * 0.5) * 10) / 10;
        }
        rows.metrics.push(row);
      }

      // Habits.
      const habitProb = slipping ? clamp(0.9 - Math.max(0, 3 - weeksAgo) * 0.25, 0.1, 0.9) : info.archetype === "steady" ? 0.75 : 0.93;
      if (rand() < habitProb) rows.habitLogs.push({ habit_id: habitIds.steps, client_id: info.clientId, log_date: date, value: Math.round(clamp(10800 + gaussian(rand) * 2200 - (slipping ? 2500 : 0), 2500, 20000)) });
      if (rand() < habitProb) rows.habitLogs.push({ habit_id: habitIds.sleep, client_id: info.clientId, log_date: date, value: Math.round(clamp(7.7 + gaussian(rand) * 0.7 - (slipping ? 1 : 0), 4, 10) * 2) / 2 });
      if (rand() < habitProb - 0.1) rows.habitLogs.push({ habit_id: habitIds.stretch, client_id: info.clientId, log_date: date, value: 1 });
    }

    // A few favourites and one saved meal each.
    rows.favourites.push(
      { client_id: info.clientId, provider: "placeholder", provider_food_id: "banana", name: food("banana").name, quantity: 118, unit: "g" },
      { client_id: info.clientId, provider: "placeholder", provider_food_id: "greek-yoghurt-0", name: food("greek-yoghurt-0").name, quantity: 170, unit: "g" },
      { client_id: info.clientId, provider: "placeholder", provider_food_id: "chicken-breast", name: food("chicken-breast").name, quantity: 150, unit: "g" },
    );
    rows.savedMeals.push({ client_id: info.clientId, name: "Usual brekkie", items: buildMeal("breakfast", 0, profile.kcal[0] * SHARE.breakfast) as never });
    clients.push(rows);
  }

  // --- review demo: a typo the coach has corrected, and one still flagged -----------------------------------------
  const mia = clients.find((c) => c.slug === "mia");
  const miaTypo = mia?.entries.filter((e) => e.provider_food_id === "chicken-breast").slice(-1)[0];
  if (miaTypo) {
    Object.assign(miaTypo, {
      coach_edited: true,
      edited_by: coachId,
      original_values: { name: miaTypo.name, quantity: 1000, unit: "g", meal: miaTypo.meal, kcal: 1650, protein_g: 310, carbs_g: 0, fat_g: 36 },
      flagged: true,
      flag_reason: "Looked like 1,000 g: corrected to 100 g",
    });
  }
  const olivia = clients.find((c) => c.slug === "olivia");
  const flaggedOlivia = olivia?.entries.slice(-3)[0];
  if (flaggedOlivia) Object.assign(flaggedOlivia, { flagged: true, flag_reason: "Is this the right amount? It's well over your usual." });
  const ben = clients.find((c) => c.slug === "ben");
  ben?.entries.push({ client_id: ben.clientId, log_date: addDays(today, -1), meal: "snacks", name: "Café brunch", quantity: 1, unit: "piece", kcal: 1150, protein_g: 18, carbs_g: 60, fat_g: 20, is_quick_add: true });

  return { foods, recipes, plans, planDays, clients };
}

export async function seedNutrition(ctx: SeedContext, identity: IdentityResult, today: YMD): Promise<void> {
  const { admin } = ctx;
  const data = buildNutritionData({ coachId: identity.coachId, today, clients: identity.clients });

  // Reseeding regenerates this module's data from scratch.
  const clientIds = data.clients.map((c) => c.clientId);
  for (const table of ["food_log_entries", "daily_logs", "favourite_foods", "saved_meals", "body_metrics", "nutrition_targets", "habits", "meal_plans"] as const) {
    await wipeWhere(admin, table, "client_id", clientIds);
  }
  await wipeWhere(admin, "foods", "id", data.foods.map((f) => f.id as string));
  await wipeWhere(admin, "recipes", "id", data.recipes.map((r) => r.id as string));
  await wipeWhere(admin, "meal_plans", "id", data.plans.map((p) => p.id as string));

  await bulkInsert(admin, "foods", data.foods);
  await bulkInsert(admin, "recipes", data.recipes);
  await bulkInsert(admin, "meal_plans", data.plans);
  await bulkInsert(admin, "meal_plan_days", data.planDays);

  for (const c of data.clients) {
    await bulkInsert(admin, "nutrition_targets", c.targets);
    await bulkInsert(admin, "food_log_entries", c.entries);
    await bulkInsert(admin, "daily_logs", c.dailyLogs);
    await bulkInsert(admin, "favourite_foods", c.favourites);
    await bulkInsert(admin, "saved_meals", c.savedMeals);
    await bulkInsert(admin, "body_metrics", c.metrics);
    await bulkInsert(admin, "habits", c.habits);
    await bulkInsert(admin, "habit_logs", c.habitLogs);
    console.log(`    ${c.slug}: ${c.entries.length} food entries, ${c.metrics.length} weigh-ins, ${c.habitLogs.length} habit logs`);
  }
}
