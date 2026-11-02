import { PLACEHOLDER_FOODS, type PlaceholderFood } from "./placeholder-data";
import type { FoodItem, FoodProvider, SearchOptions } from "./types";

export function placeholderToItem(p: PlaceholderFood): FoodItem {
  return {
    provider: "placeholder",
    providerFoodId: p.id,
    name: p.name,
    brand: null,
    barcode: null,
    servingSize: p.servingSize,
    servingUnit: p.unit,
    nutrients: { kcal: p.kcal, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG, fibreG: p.fibreG ?? null, sugarG: p.sugarG ?? null, sodiumMg: null },
    portions: p.portions,
    // Every placeholder item is, by rule, unverified placeholder data.
    source: "placeholder",
    verified: false,
  };
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const tokens = (query: string) => fold(query).split(/[^a-z0-9]+/).filter(Boolean);

/** A seed of common Australian foods and a few supplements for development and demos. Not a real database. */
export class PlaceholderProvider implements FoodProvider {
  readonly id = "placeholder" as const;

  async search(query: string, options: SearchOptions = {}): Promise<FoodItem[]> {
    const wanted = tokens(query);
    if (wanted.length === 0) return [];
    return PLACEHOLDER_FOODS.filter((p) => {
      const haystack = fold(p.name);
      return wanted.every((t) => haystack.includes(t));
    })
      .slice(0, options.limit ?? 25)
      .map(placeholderToItem);
  }

  async getByBarcode(): Promise<FoodItem | null> {
    return null; // placeholder foods have no barcodes
  }

  async getById(id: string): Promise<FoodItem | null> {
    const p = PLACEHOLDER_FOODS.find((x) => x.id === id);
    return p ? placeholderToItem(p) : null;
  }
}
