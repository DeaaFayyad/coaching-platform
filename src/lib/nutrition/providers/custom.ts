import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/db/types";
import { parsePortions } from "../portions";
import { tokens } from "./placeholder";
import type { FoodItem, FoodProvider, SearchOptions } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rowToItem(row: Tables<"foods">): FoodItem {
  const n = (v: number | null) => (v === null ? null : Number(v));
  return {
    provider: "custom",
    providerFoodId: row.id,
    name: row.name,
    brand: row.brand,
    barcode: row.barcode,
    servingSize: Number(row.serving_size),
    servingUnit: row.serving_unit,
    nutrients: {
      kcal: Number(row.kcal),
      proteinG: Number(row.protein_g),
      carbsG: Number(row.carbs_g),
      fatG: Number(row.fat_g),
      fibreG: n(row.fibre_g),
      sugarG: n(row.sugar_g),
      sodiumMg: n(row.sodium_mg),
    },
    portions: parsePortions(row.portions),
    source: row.source,
    verified: row.verified,
  };
}

/**
 * Foods created by coaches and clients, stored in our database. Runs on the CALLER's Supabase client, so
 * Row Level Security decides what they can see (their coach's network, verified foods, their own).
 */
export class CustomFoodProvider implements FoodProvider {
  readonly id = "custom" as const;

  constructor(private readonly supabase: SupabaseClient<Database>) {}

  async search(query: string, options: SearchOptions = {}): Promise<FoodItem[]> {
    const wanted = tokens(query);
    if (wanted.length === 0) return [];
    // Tokens are reduced to [a-z0-9], so they are safe inside a PostgREST filter expression.
    const first = wanted[0];
    const { data, error } = await this.supabase
      .from("foods")
      .select("*")
      .or(`name.ilike.%${first}%,brand.ilike.%${first}%`)
      .order("verified", { ascending: false })
      .order("name")
      .limit(60);
    if (error) throw error;
    const items = data.map(rowToItem).filter((item) => {
      const hay = tokens(`${item.name} ${item.brand ?? ""}`).join(" ");
      return wanted.every((t) => hay.includes(t));
    });
    return items.slice(0, options.limit ?? 25);
  }

  async getByBarcode(code: string): Promise<FoodItem | null> {
    if (!/^[0-9]{6,14}$/.test(code)) return null;
    const { data, error } = await this.supabase.from("foods").select("*").eq("barcode", code).order("verified", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data ? rowToItem(data) : null;
  }

  async getById(id: string): Promise<FoodItem | null> {
    if (!UUID.test(id)) return null;
    const { data, error } = await this.supabase.from("foods").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? rowToItem(data) : null;
  }
}
