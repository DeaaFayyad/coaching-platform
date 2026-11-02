import { portionSchema, type Portion } from "../portions";
import type { ServingUnit } from "../types";

/**
 * DEV/DEMO ONLY. Approximate values for common Australian foods plus a few supplement examples, so the
 * diary can be exercised before a real food database is chosen (TBC, see registry.ts). These are rounded
 * from general nutrition knowledge, are NOT verified, and must never be presented as accurate.
 * Nutrients are per `servingSize` `unit`: 100 g or 100 mL (a gram/mL basis for every food), with household
 * measures as named `portions` ("scoop" = 30 g, "medium banana" = 118 g), never baked into the food's name.
 */
export interface PlaceholderFood {
  id: string;
  name: string;
  servingSize: number;
  unit: ServingUnit;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG?: number;
  sugarG?: number;
  portions: Portion[];
}

type Extra = { fibreG?: number; sugarG?: number };

const f = (id: string, name: string, servingSize: number, unit: ServingUnit, kcal: number, proteinG: number, carbsG: number, fatG: number, extra: Extra = {}): RawFood => ({
  id, name, servingSize, unit, kcal, proteinG, carbsG, fatG, ...extra,
});

type RawFood = Omit<PlaceholderFood, "portions">;

const round1 = (v: number) => Math.round(v * 10) / 10;
/** Values quoted for one piece weighing `grams`, restated per 100 g so every food shares the gram basis. */
const perPiece = (id: string, name: string, grams: number, kcal: number, proteinG: number, carbsG: number, fatG: number, extra: Extra = {}): RawFood => {
  const k = 100 / grams;
  return f(id, name, 100, "g", Math.round(kcal * k), round1(proteinG * k), round1(carbsG * k), round1(fatG * k), {
    ...(extra.fibreG !== undefined ? { fibreG: round1(extra.fibreG * k) } : {}),
    ...(extra.sugarG !== undefined ? { sugarG: round1(extra.sugarG * k) } : {}),
  });
};

const RAW_FOODS: RawFood[] = [
  // Meat, fish, eggs, dairy
  f("chicken-breast", "Chicken breast, cooked, skinless", 100, "g", 165, 31, 0, 3.6),
  f("beef-mince-lean", "Beef mince, lean, cooked", 100, "g", 195, 27, 0, 9),
  f("kangaroo-fillet", "Kangaroo fillet, raw", 100, "g", 98, 22, 0, 1),
  f("lamb-leg-lean", "Lamb leg, lean, roasted", 100, "g", 190, 30, 0, 7.5),
  f("salmon", "Salmon, Atlantic, cooked", 100, "g", 206, 22, 0, 12),
  f("barramundi", "Barramundi, cooked", 100, "g", 125, 25, 0, 2.5),
  f("tuna-springwater", "Tuna, canned in springwater, drained", 100, "g", 110, 25, 0, 1),
  perPiece("egg-whole", "Egg, whole", 55, 78, 6.5, 0.4, 5.3),
  f("egg-white", "Egg white", 100, "g", 52, 11, 0.7, 0.2),
  f("greek-yoghurt-0", "Greek yoghurt, plain, 0% fat", 100, "g", 55, 10, 3.5, 0.3, { sugarG: 3.5 }),
  f("milk-full-cream", "Milk, full cream", 100, "mL", 66, 3.4, 4.8, 3.7, { sugarG: 4.8 }),
  f("milk-skim", "Milk, skim", 100, "mL", 35, 3.4, 5, 0.1, { sugarG: 5 }),
  f("soy-milk", "Soy milk, unsweetened", 100, "mL", 33, 3, 1, 1.8),
  f("cheddar", "Cheese, cheddar", 100, "g", 403, 25, 1.3, 33),
  f("cottage-cheese", "Cottage cheese", 100, "g", 98, 11, 3.4, 4.3),
  // Grains, starchy foods
  f("white-rice-cooked", "White rice, cooked", 100, "g", 130, 2.7, 28, 0.3, { fibreG: 0.4 }),
  f("brown-rice-cooked", "Brown rice, cooked", 100, "g", 123, 2.7, 26, 1, { fibreG: 1.8 }),
  f("rolled-oats", "Rolled oats, dry", 100, "g", 379, 13.2, 67.7, 6.5, { fibreG: 10 }),
  perPiece("bread-wholemeal-slice", "Bread, wholemeal", 40, 100, 4, 17, 1.2, { fibreG: 3 }),
  perPiece("wheat-biscuit-cereal", "Wheat biscuit cereal", 30, 105, 3.5, 20, 0.8, { fibreG: 3.4 }),
  f("pasta-cooked", "Pasta, cooked", 100, "g", 158, 5.8, 31, 0.9, { fibreG: 1.8 }),
  f("sweet-potato-baked", "Sweet potato, baked", 100, "g", 90, 2, 20.7, 0.1, { fibreG: 3 }),
  f("potato-boiled", "Potato, boiled", 100, "g", 87, 1.9, 20, 0.1, { fibreG: 1.8 }),
  // Fruit and veg
  perPiece("banana", "Banana", 118, 105, 1.3, 27, 0.4, { fibreG: 3.1, sugarG: 14 }),
  perPiece("apple", "Apple", 182, 95, 0.5, 25, 0.3, { fibreG: 4.4, sugarG: 19 }),
  f("blueberries", "Blueberries", 100, "g", 57, 0.7, 14.5, 0.3, { fibreG: 2.4 }),
  f("avocado", "Avocado", 100, "g", 160, 2, 8.5, 14.7, { fibreG: 6.7 }),
  f("broccoli-cooked", "Broccoli, cooked", 100, "g", 35, 2.4, 7.2, 0.4, { fibreG: 3.3 }),
  f("spinach-raw", "Baby spinach, raw", 100, "g", 23, 2.9, 3.6, 0.4, { fibreG: 2.2 }),
  f("carrot-raw", "Carrot, raw", 100, "g", 41, 0.9, 9.6, 0.2, { fibreG: 2.8 }),
  f("tomato", "Tomato", 100, "g", 18, 0.9, 3.9, 0.2, { fibreG: 1.2 }),
  f("pumpkin-roasted", "Pumpkin, roasted", 100, "g", 65, 1.5, 12, 0.5, { fibreG: 2 }),
  f("orange-juice", "Orange juice", 100, "mL", 45, 0.7, 10, 0.2, { sugarG: 8.4 }),
  // Nuts, oils, legumes, other
  f("almonds", "Almonds", 100, "g", 579, 21, 22, 50, { fibreG: 12.5 }),
  f("macadamias", "Macadamia nuts", 100, "g", 718, 8, 14, 76, { fibreG: 8.6 }),
  f("peanut-butter", "Peanut butter, natural", 100, "g", 588, 25, 20, 50, { fibreG: 6 }),
  f("olive-oil", "Olive oil", 100, "g", 884, 0, 0, 100),
  f("hummus", "Hummus", 100, "g", 166, 8, 14, 10, { fibreG: 6 }),
  f("lentils-cooked", "Lentils, cooked", 100, "g", 116, 9, 20, 0.4, { fibreG: 7.9 }),
  f("chickpeas-canned", "Chickpeas, canned, drained", 100, "g", 139, 7, 22, 2.8, { fibreG: 6 }),
  f("tofu-firm", "Tofu, firm", 100, "g", 144, 15.8, 2.8, 8.7, { fibreG: 1.9 }),
  f("dark-chocolate-70", "Dark chocolate, 70% cocoa", 100, "g", 598, 7.8, 46, 43, { fibreG: 11, sugarG: 24 }),
  f("sports-drink", "Sports drink", 100, "mL", 26, 0, 6.5, 0, { sugarG: 6 }),
  // Supplement examples (placeholder values; real products vary widely)
  perPiece("whey-protein-scoop", "Whey protein isolate", 30, 110, 25, 1.5, 0.5),
  perPiece("protein-bar", "Protein bar", 60, 220, 20, 22, 7),
  f("creatine-monohydrate", "Creatine monohydrate", 100, "g", 0, 0, 0, 0),
];

/** Household measures by food id; `amount` is in the food's own unit (g, or mL for drinks). */
const PORTIONS: Record<string, [label: string, amount: number][]> = {
  "chicken-breast": [["small breast", 120], ["large breast", 200]],
  "egg-whole": [["large egg", 55]],
  "egg-white": [["egg white", 33]],
  "greek-yoghurt-0": [["tub", 170], ["tablespoon", 20]],
  "milk-full-cream": [["cup", 250], ["tablespoon", 20]],
  "milk-skim": [["cup", 250]],
  "soy-milk": [["cup", 250]],
  cheddar: [["slice", 20]],
  "white-rice-cooked": [["cup", 160]],
  "brown-rice-cooked": [["cup", 160]],
  "rolled-oats": [["½ cup", 40]],
  "bread-wholemeal-slice": [["slice", 40]],
  "wheat-biscuit-cereal": [["biscuit", 15]],
  "pasta-cooked": [["cup", 140]],
  "sweet-potato-baked": [["medium potato", 150]],
  "potato-boiled": [["medium potato", 135]],
  banana: [["medium banana", 118], ["small banana", 90], ["large banana", 136]], // the first portion is the default
  apple: [["medium apple", 182]],
  blueberries: [["handful", 40], ["punnet", 125]],
  avocado: [["half avocado", 75]],
  "carrot-raw": [["medium carrot", 60]],
  tomato: [["medium tomato", 120]],
  "orange-juice": [["glass", 250]],
  almonds: [["handful", 28]],
  macadamias: [["handful", 30]],
  "peanut-butter": [["tablespoon", 20]],
  "olive-oil": [["tablespoon", 18], ["teaspoon", 5]],
  hummus: [["tablespoon", 20]],
  "dark-chocolate-70": [["square", 10]],
  "sports-drink": [["bottle", 600]],
  "whey-protein-scoop": [["scoop", 30]],
  "protein-bar": [["bar", 60]],
  "creatine-monohydrate": [["serve", 5]],
};

export const PLACEHOLDER_FOODS: PlaceholderFood[] = RAW_FOODS.map((food) => ({
  ...food,
  portions: (PORTIONS[food.id] ?? []).map(([label, amount]) => portionSchema.parse({ label, amount })),
}));
