import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";

export interface SeedContext {
  /** Service-role client: seeding bypasses RLS on purpose. */
  admin: SupabaseClient<Database>;
  password: string;
}

/** A tiny deterministic PRNG (mulberry32) so every seed run produces identical data. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
