import { describe, expect, it } from "vitest";
import { entryChecks } from "./entries";
import { PlaceholderProvider } from "./providers/placeholder";
import { entryInsertFromStored, recipeItem, recipeTotals, rescaleStored, storedItemFromFood, storedItemNutrients, storedItemSchema } from "./stored-item";

const placeholder = new PlaceholderProvider();

describe("storedItemFromFood", () => {
  it("snapshots nutrients for the quantity and keeps the provider reference", async () => {
    const chicken = (await placeholder.getById("chicken-breast"))!;
    const item = storedItemFromFood(chicken, 150);
    expect(item).toMatchObject({ provider: "placeholder", provider_food_id: "chicken-breast", food_id: null, quantity: 150, unit: "g", kcal: 247.5, protein_g: 46.5, is_quick_add: false });
  });

  it("links custom foods to their row", () => {
    const item = storedItemFromFood({ provider: "custom", providerFoodId: "7b1c1f0e-0000-4000-8000-000000000001", name: "Shake", brand: "Home", barcode: null, servingSize: 1, servingUnit: "piece", nutrients: { kcal: 250, proteinG: 30, carbsG: 20, fatG: 5, fibreG: null, sugarG: null, sodiumMg: null }, source: "coach", verified: true }, 2);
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
    const item = storedItemFromFood((await placeholder.getById("egg-whole"))!, 3);
    const row = entryInsertFromStored(item, { clientId: "c", date: "2026-11-02", meal: "breakfast" });
    expect(row).toMatchObject({ client_id: "c", log_date: "2026-11-02", meal: "breakfast", quantity: 3, unit: "piece", provider: "placeholder" });
    expect(storedItemNutrients(item).kcal).toBe(row.kcal);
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
