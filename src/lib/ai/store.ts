import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toJson } from "@/lib/db/json";
import type { Database } from "@/lib/db/types";
import type { InsightKind, NewInsight, StoredInsight } from "./runner-core";

type Db = SupabaseClient<Database>;

/** Reads and writes ai_insights as whoever `db` is (a coach's own session in the app, the service client in the daily job). */
export function insightStore(db: Db, coachId: string) {
  return {
    async find(kind: InsightKind, hash: string): Promise<StoredInsight | null> {
      const { data, error } = await db.from("ai_insights").select("id, content, model, prompt_version").eq("coach_id", coachId).eq("kind", kind).eq("input_hash", hash).maybeSingle();
      if (error) throw error;
      return data ? { id: data.id, content: data.content, model: data.model, promptVersion: data.prompt_version } : null;
    },

    async save(row: NewInsight): Promise<string | null> {
      if (row.replace) {
        await db.from("ai_insights").delete().eq("coach_id", coachId).eq("kind", row.kind).eq("input_hash", row.inputHash);
      }
      const { data, error } = await db
        .from("ai_insights")
        .insert({ coach_id: coachId, client_id: row.clientId, kind: row.kind, subject_key: row.subjectKey.slice(0, 120), input_hash: row.inputHash, model: row.model.slice(0, 80), prompt_version: row.promptVersion, content: toJson(row.content), source_refs: toJson(row.sourceRefs) })
        .select("id")
        .single();
      if (error?.code === "23505") {
        // Two requests raced to store the same answer: keep the one that won.
        const { data: existing } = await db.from("ai_insights").select("id").eq("coach_id", coachId).eq("kind", row.kind).eq("input_hash", row.inputHash).maybeSingle();
        return existing?.id ?? null;
      }
      if (error) throw error;
      return data.id;
    },
  };
}
