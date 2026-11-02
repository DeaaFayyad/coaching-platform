import { describe, expect, it } from "vitest";
import { entryChecks } from "./entries";
import { PlaceholderProvider } from "./providers/placeholder";
import { portionQuantity } from "./portions";
import { entryInsertFromStored, recipeItem, recipeTotals, rescaleStored, storedItemFromEntry, storedItemFromFood, storedItemNutrients, storedItemSchema } from "./stored-item";

const placeholder = new PlaceholderProvider();

describe("storedItemFromFood", () => {
  it("snapshots nutrients for the quantity and keeps the provider reference", async () => {
    const chicken = (await placeholder.getById("chicken-breast"))!;
    const item = storedItemFromFood(chicken, 150);
    expect(item).toMatchObject({ provider: "placeholder", provider_food_id: "chicken-breast", food_id: null, quantity: 150, unit: "g", kcal: 247.5, protein_g: 46.5, is_quick_add: false });
  });

  it("links custom foods to their row", () => {
    const item = storedItemFromFood({ provider: "custom", providerFoodId: "7b1c1f0e-0000-4000-8000-000000000001", name: "Shake", brand: "Home", barcode: null, servingSize: 1, servingUnit: "piece", nutrients: { kcal: 250, proteinG: 30, carbsG: 20, fatG: 5, fibreG: null, sugarG: null, sodiumMg: null }, portions: [], source: "coach", verified: true }, 2);
    expect(item.food_id).toBe("7b1c1f0e-0000-4000-8000-000000000001");
    expect(item.kcal).toBe(500);
  });

  it("produces something the schema accepts, and the schema rejects bad data", async () => {
    const item = storedItemFromFood((await placeholder.getById("banana"))!, 2);
    expect(storedItemSchema.safeParse(item).success).toBe(true);
    expect(storedItemSchema.safeParse({ ...item, quantity: 0 }).success).toBe(false);
    expect(storedItemSchema.safeParse({ ...item, kcal: -5 }).success).toBe(false);
    expect(storedItemSchema.safeParse({ ...item, unit: "oz" }).success).toBe(false);
    expect(storedItemSchema.safeParse({ ...item, provider: "scraped" }).success).toBe(false);
  });
});

describe("recipeTotals", () => {
  it("sums ingredients and divides by servings", async () => {
    const oats = storedItemFromFood((await placeholder.getById("rolled-oats"))!, 80);
    const milk = storedItemFromFood((await placeholder.getById("milk-full-cream"))!, 200);
    const { total, perServing } = recipeTotals([oats, milk], 2);
    expect(total.kcal).toBeCloseTo(oats.kcal + milk.kcal, 1);
    expect(perServing.kcal).toBeCloseTo((oats.kcal + milk.kcal) / 2, 0);
    expect(perServing.fibreG).toBe(4);
  });

  it("handles an empty recipe", () => {
    expect(recipeTotals([], 1).total.kcal).toBe(0);
  });
});

describe("entry helpers", () => {
  it("maps a stored item to a diary insert", async () => {
    const item = storedItemFromFood((await placeholder.getById("chicken-breast"))!, 150);
    const row = entryInsertFromStored(item, { clientId: "c", date: "2026-11-02", meal: "lunch" });
    expect(row).toMatchObject({ client_id: "c", log_date: "2026-11-02", meal: "lunch", quantity: 150, unit: "g", provider: "placeholder", portion_label: null, portion_count: null });
    expect(storedItemNutrients(item).kcal).toBe(row.kcal);
  });

  it("keeps the real quantity in grams when an amount is entered as a named portion", async () => {
    const egg = (await placeholder.getById("egg-whole"))!;
    const large = egg.portions[0];
    const item = storedItemFromFood(egg, portionQuantity(large, 3), { label: large.label, count: 3 });
    expect(item).toMatchObject({ quantity: 165, unit: "g", portion_label: "large egg", portion_count: 3 });
    expect(item.kcal).toBeCloseTo(234, 0); // 3 eggs of 78 kcal
    const row = entryInsertFromStored(item, { clientId: "c", date: "2026-11-02", meal: "breakfast" });
    expect(row).toMatchObject({ quantity: 165, unit: "g", portion_label: "large egg", portion_count: 3 });
    expect(storedItemFromEntry({ ...(row as Record<string, unknown>), id: "x", created_at: "", updated_at: "", flagged: false, flag_reason: null, coach_edited: false, edited_by: null, original_values: null } as never)).toMatchObject({ portion_label: "large egg", portion_count: 3 });
  });

  it("forgets the portion when the amount is changed on its own", async () => {
    const whey = (await placeholder.getById("whey-protein-scoop"))!;
    const item = storedItemFromFood(whey, 60, { label: "scoop", count: 2 });
    expect(rescaleStored(item, 45)).toMatchObject({ quantity: 45, portion_label: null, portion_count: null });
  });

  it("still accepts stored items written before portions existed", () => {
    const old = { name: "Egg", brand: null, provider: "placeholder", provider_food_id: "egg-whole", food_id: null, quantity: 3, unit: "piece", kcal: 234, protein_g: 19.5, carbs_g: 1.2, fat_g: 15.9, fibre_g: null, sugar_g: null, sodium_mg: null };
    expect(storedItemSchema.parse(old)).toMatchObject({ portion_label: null, portion_count: null });
  });

  it("rejects half a portion: a name with no count, or a count with no name", () => {
    const base = { name: "x", brand: null, provider: null, provider_food_id: null, food_id: null, quantity: 1, unit: "g", kcal: 1, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: null, sugar_g: null, sodium_mg: null };
    expect(storedItemSchema.safeParse({ ...base, portion_label: "scoop", portion_count: null }).success).toBe(false);
    expect(storedItemSchema.safeParse({ ...base, portion_label: null, portion_count: 2 }).success).toBe(false);
    expect(storedItemSchema.safeParse({ ...base, portion_label: "scoop", portion_count: 2 }).success).toBe(true);
  });

  it("flags entries that need a second look", () => {
    const base = { isQuickAdd: false, flagged: false };
    const ok = entryChecks({ ...base, nutrients: { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6, fibreG: null, sugarG: null, sodiumMg: null } });
    expect(ok.needsReview).toBe(false);
    const typo = entryChecks({ ...base, nutrients: { kcal: 2500, proteinG: 310, carbsG: 0, fatG: 36, fibreG: null, sugarG: null, sodiumMg: null } });
    expect(typo.outlier.isOutlier).toBe(true);
    expect(typo.needsReview).toBe(true);
    const mismatch = entryChecks({ ...base, nutrients: { kcal: 600, proteinG: 10, carbsG: 10, fatG: 5, fibreG: null, sugarG: null, sodiumMg: null } });
    expect(mismatch.energy.status).toBe("mismatch");
    expect(entryChecks({ ...base, flagged: true, nutrients: { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6, fibreG: null, sugarG: null, sodiumMg: null } }).needsReview).toBe(true);
  });
});

describe("rescaleStored", () => {
  it("rescales every nutrient from the item's own snapshot", async () => {
    const chicken = storedItemFromFood((await placeholder.getById("chicken-breast"))!, 100);
    const double = rescaleStored(chicken, 200);
    expect(double).toMatchObject({ quantity: 200, kcal: 330, protein_g: 62, fat_g: 7.2 });
    expect(rescaleStored(double, 100)).toEqual(chicken);
    expect(chicken.quantity).toBe(100); // original untouched
  });

  it("keeps unknown optional nutrients unknown and rejects bad amounts", async () => {
    const egg = storedItemFromFood((await placeholder.getById("egg-whole"))!, 1);
    expect(rescaleStored(egg, 2).sodium_mg).toBeNull();
    expect(() => rescaleStored(egg, 0)).toThrow(RangeError);
  });
});

describe("recipeItem", () => {
  it("turns servings of a recipe into a plan item with the right snapshot", async () => {
    const oats = storedItemFromFood((await placeholder.getById("rolled-oats"))!, 80);
    const milk = storedItemFromFood((await placeholder.getById("milk-full-cream"))!, 200);
    const recipe = { id: "7b1c1f0e-0000-4000-8000-000000000009", name: "Overnight oats", servings: 2, items: [oats, milk] };
    const one = recipeItem(recipe, 1);
    const two = recipeItem(recipe, 2);
    expect(one).toMatchObject({ recipe_id: recipe.id, name: "Overnight oats", unit: "piece", quantity: 1, provider: null });
    expect(one.kcal).toBeCloseTo((oats.kcal + milk.kcal) / 2, 0);
    expect(two.kcal).toBeCloseTo(oats.kcal + milk.kcal, 0);
    expect(storedItemSchema.safeParse(one).success).toBe(true);
  });
});
