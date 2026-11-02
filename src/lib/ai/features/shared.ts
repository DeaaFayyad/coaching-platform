import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import type { UnavailableReason } from "../runner-core";

export type Db = SupabaseClient<Database>;

export type FeatureReason = UnavailableReason | "not_configured" | "disabled" | "client_excluded" | "needs_human" | "not_found";

/** Every feature's "no AI this time" answer. The caller shows the message and carries on without AI. */
export interface FeatureUnavailable {
  status: "unavailable";
  reason: FeatureReason;
  message: string;
}

export const unavailable = (reason: FeatureReason, message: string): FeatureUnavailable => ({ status: "unavailable", reason, message });

/** Categories of safety flag currently open for a client, from any source. Any open flag means "a person must look". */
export async function openFlagCategories(db: Db, clientId: string): Promise<string[]> {
  const { data, error } = await db.from("attention_flags").select("category").eq("client_id", clientId).eq("status", "open").limit(20);
  if (error) throw error;
  return [...new Set(data.map((f) => f.category))];
}
