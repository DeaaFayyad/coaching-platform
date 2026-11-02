import type { Portion } from "../portions";
import type { Nutrients, ServingUnit } from "../types";

export type FoodProviderId = "custom" | "placeholder" | "external";

/** A food as the app sees it, regardless of where it came from. Nutrients are per `servingSize` of `servingUnit`. */
export interface FoodItem {
  provider: FoodProviderId;
  /** Id within the provider: a uuid for custom foods, a slug for placeholder foods. */
  providerFoodId: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  servingSize: number;
  servingUnit: ServingUnit;
  nutrients: Nutrients;
  /** Named household measures ("scoop" = 30 g). The nutrients stay per `servingSize` of `servingUnit`. */
  portions: Portion[];
  /** "custom" | "coach" | "client" | "placeholder" | ... */
  source: string;
  verified: boolean;
}

export interface SearchOptions {
  limit?: number;
}

export interface FoodProvider {
  readonly id: FoodProviderId;
  search(query: string, options?: SearchOptions): Promise<FoodItem[]>;
  getByBarcode(code: string): Promise<FoodItem | null>;
  getById(id: string): Promise<FoodItem | null>;
}
