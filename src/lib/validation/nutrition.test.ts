import { describe, expect, it } from "vitest";
import { portionsFromRows } from "@/lib/nutrition/portions";
import { addEntrySchema, barcodeSchema, createHabitSchema, foodFormSchema, logMetricsSchema, mealPlanSchema, quickEntrySchema, registerPhotoSchema, targetsFormSchema } from "./nutrition";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("diary schemas", () => {
  it("accepts a portion as a name and a count, and rejects a nameless or empty one", () => {
    const base = { date: "2026-11-02", meal: "lunch", ref: { provider: "placeholder", id: "whey-protein-scoop" }, quantity: 60 };
    expect(addEntrySchema.safeParse({ ...base, portion: { label: "scoop", count: 2 } }).success).toBe(true);
    expect(addEntrySchema.safeParse({ ...base, portion: { label: "", count: 2 } }).success).toBe(false);
    expect(addEntrySchema.safeParse({ ...base, portion: { label: "scoop", count: 0 } }).success).toBe(false);
  });

  it("accepts a food reference but only from known providers", () => {
    expect(addEntrySchema.safeParse({ date: "2026-11-02", meal: "lunch", ref: { provider: "placeholder", id: "banana" }, quantity: 1 }).success).toBe(true);
    expect(addEntrySchema.safeParse({ date: "2026-11-02", meal: "lunch", ref: { provider: "scraped", id: "x" }, quantity: 1 }).success).toBe(false);
    expect(addEntrySchema.safeParse({ date: "2026-11-02", meal: "brunch", ref: { provider: "custom", id: "x" }, quantity: 1 }).success).toBe(false);
    expect(addEntrySchema.safeParse({ date: "2026-11-02", meal: "lunch", ref: { provider: "custom", id: "x" }, quantity: 0 }).success).toBe(false);
  });

  it("quick adds default macros to zero and bound calories", () => {
    const q = quickEntrySchema.parse({ date: "2026-11-02", meal: "snacks", kcal: 250 });
    expect(q).toMatchObject({ name: "", protein_g: 0, carbs_g: 0, fat_g: 0 });
    expect(quickEntrySchema.safeParse({ date: "2026-11-02", meal: "snacks", kcal: 999999 }).success).toBe(false);
  });

  it("only accepts plausible barcodes", () => {
    expect(barcodeSchema.safeParse({ code: "9300633000001" }).success).toBe(true);
    expect(barcodeSchema.safeParse({ code: "12ab" }).success).toBe(false);
    expect(barcodeSchema.safeParse({ code: "123456789012345" }).success).toBe(false);
  });
});

describe("foodFormSchema", () => {
  const base = { name: " Home shake ", serving_size: "250", serving_unit: "mL", kcal: "220", protein_g: "30", carbs_g: "15", fat_g: "4" };

  it("parses a typical form submission", () => {
    const f = foodFormSchema.parse({ ...base, brand: "", barcode: "", fibre_g: "", sodium_mg: "120" });
    expect(f).toMatchObject({ name: "Home shake", serving_size: 250, serving_unit: "mL", kcal: 220 });
    expect(f.brand).toBeUndefined();
    expect(f.barcode).toBeUndefined();
    expect(f.sodium_mg).toBe(120);
  });

  it("reads named portions from a form (one pair per row, blank rows skipped)", () => {
    const one = foodFormSchema.parse({ ...base, portion_label: "scoop", portion_amount: "30" });
    expect(portionsFromRows(one.portion_label, one.portion_amount)).toEqual([{ label: "scoop", amount: 30 }]);
    const many = foodFormSchema.parse({ ...base, portion_label: ["scoop", "", "heaped scoop"], portion_amount: ["30", "", "45,5"] });
    expect(portionsFromRows(many.portion_label, many.portion_amount)).toEqual([{ label: "scoop", amount: 30 }, { label: "heaped scoop", amount: 45.5 }]);
    expect(portionsFromRows(foodFormSchema.parse(base).portion_label, foodFormSchema.parse(base).portion_amount)).toEqual([]);
  });

  it("rejects half-filled, repeated or impossible portions, and portions on a per-piece food", () => {
    const bad = (extra: object) => foodFormSchema.safeParse({ ...base, ...extra });
    expect(bad({ portion_label: "scoop", portion_amount: "" }).success).toBe(false);
    expect(bad({ portion_label: "", portion_amount: "30" }).success).toBe(false);
    expect(bad({ portion_label: ["scoop", "Scoop"], portion_amount: ["30", "35"] }).success).toBe(false);
    expect(bad({ portion_label: "scoop", portion_amount: "0" }).success).toBe(false);
    expect(bad({ portion_label: "scoop", portion_amount: "abc" }).success).toBe(false);
    expect(bad({ portion_label: "scoop", portion_amount: "30", serving_unit: "piece" }).success).toBe(false);
  });

  it("rejects nonsense", () => {
    expect(foodFormSchema.safeParse({ ...base, serving_size: "0" }).success).toBe(false);
    expect(foodFormSchema.safeParse({ ...base, serving_unit: "cups" }).success).toBe(false);
    expect(foodFormSchema.safeParse({ ...base, barcode: "abc" }).success).toBe(false);
    expect(foodFormSchema.safeParse({ ...base, kcal: "-5" }).success).toBe(false);
  });
});

describe("targetsFormSchema", () => {
  const form = { client_id: id(1), effective_from: "2026-11-02", training_kcal: "2600", training_protein_g: "180", training_carbs_g: "300", training_fat_g: "70", rest_kcal: "2300", rest_protein_g: "180", rest_carbs_g: "230", rest_fat_g: "70" };

  it("needs both training and rest-day targets", () => {
    expect(targetsFormSchema.safeParse(form).success).toBe(true);
    const { rest_kcal: _omit, ...missing } = form;
    void _omit;
    expect(targetsFormSchema.safeParse(missing).success).toBe(false);
    expect(targetsFormSchema.safeParse({ ...form, training_kcal: "100" }).success).toBe(false);
  });
});

describe("mealPlanSchema", () => {
  const item = { id: id(9), name: "Chicken", brand: null, provider: "placeholder", provider_food_id: "chicken-breast", food_id: null, recipe_id: null, quantity: 150, unit: "g", kcal: 247.5, protein_g: 46.5, carbs_g: 0, fat_g: 5.4, fibre_g: null, sugar_g: null, sodium_mg: null, is_quick_add: false };
  const plan = (days: unknown[]) => ({ id: id(1), name: "Cut plan", notes: "", days });

  it("accepts days > meals > items", () => {
    expect(mealPlanSchema.safeParse(plan([{ id: id(2), name: "Training day", day_type: "training", meals: [{ id: id(3), name: "Lunch", items: [item] }] }])).success).toBe(true);
  });

  it("rejects bad shapes: duplicate days, unknown day type, negative nutrients", () => {
    const day = { id: id(2), name: "D", day_type: null, meals: [] };
    expect(mealPlanSchema.safeParse(plan([day, day])).success).toBe(false);
    expect(mealPlanSchema.safeParse(plan([{ ...day, day_type: "cheat" }])).success).toBe(false);
    expect(mealPlanSchema.safeParse(plan([{ ...day, meals: [{ id: id(3), name: "L", items: [{ ...item, kcal: -1 }] }] }])).success).toBe(false);
  });
});

describe("progress and habit schemas", () => {
  it("needs at least one measurement", () => {
    expect(logMetricsSchema.safeParse({ measured_on: "2026-11-02", notes: "felt great" }).success).toBe(false);
    expect(logMetricsSchema.safeParse({ measured_on: "2026-11-02", weight_kg: "82.4", waist_cm: "" }).success).toBe(true);
    expect(logMetricsSchema.safeParse({ measured_on: "2026-11-02", weight_kg: "5" }).success).toBe(false);
  });

  it("photo paths must be {uuid}/{uuid}.jpg", () => {
    const a = id(1);
    expect(registerPhotoSchema.safeParse({ path: `${a}/${id(2)}.jpg`, pose: "front", taken_on: "2026-11-02" }).success).toBe(true);
    for (const path of ["../etc/passwd", `${a}/x.jpg`, `${a}/${id(2)}.svg`, `${a}/../${id(2)}.jpg`]) {
      expect(registerPhotoSchema.safeParse({ path, pose: "front", taken_on: "2026-11-02" }).success, path).toBe(false);
    }
  });

  it("habit presets", () => {
    expect(createHabitSchema.parse({ kind: "steps", name: "Steps", target: "10000", unit: "steps", client_id: "" }).client_id).toBeUndefined();
    expect(createHabitSchema.safeParse({ kind: "water_ml", name: "x" }).success).toBe(false);
  });
});
