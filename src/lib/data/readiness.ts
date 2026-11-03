import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { isLevel, type Readiness } from "@/lib/readiness/spec";

type Db = SupabaseClient<Database>;

/** What a client tapped on one day, if they did. Read as the client or as their own coach. */
export async function getReadiness(db: Db, clientId: string, date: string): Promise<Readiness | null> {
  const { data, error } = await db.from("readiness_checks").select("sleep, soreness, energy").eq("client_id", clientId).eq("check_date", date).maybeSingle();
  if (error) throw error;
  return data && isLevel(data.sleep) && isLevel(data.soreness) && isLevel(data.energy) ? { sleep: data.sleep, soreness: data.soreness, energy: data.energy } : null;
}
