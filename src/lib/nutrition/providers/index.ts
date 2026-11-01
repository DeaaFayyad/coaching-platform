import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { CustomFoodProvider } from "./custom";
import { ExternalProvider } from "./external";
import { PlaceholderProvider } from "./placeholder";
import { FoodProviderRegistry } from "./registry";

export * from "./errors";
export * from "./registry";
export type * from "./types";

/**
 * The app's registry for one signed-in user: their custom foods (RLS-scoped), the placeholder seed, and the
 * not-yet-configured external provider.
 * TBC: food database source (AFCD / Open Food Facts / FSANZ Branded Food Database / other, licences to be checked)
 */
export function createFoodRegistry(supabase: SupabaseClient<Database>): FoodProviderRegistry {
  return new FoodProviderRegistry([new CustomFoodProvider(supabase), new PlaceholderProvider(), new ExternalProvider()]);
}
