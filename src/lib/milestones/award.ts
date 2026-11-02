import "server-only";
import type { Milestone } from "@/lib/stats/milestones";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Records milestones the stats layer found. Milestones are facts worked out by code from a client's own history, so they
 * are written with the service role (no signed-in user, client or coach, can create one). The database holds one row per
 * client per key and this ignores duplicates, so running it twice, or from two places at once, awards nothing twice.
 */
export async function awardMilestones(clientId: string, milestones: Milestone[]): Promise<number> {
  if (milestones.length === 0) return 0;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("milestones")
    .upsert(
      milestones.map((m) => ({ client_id: clientId, key: m.key, kind: m.kind, title: m.title, detail: m.detail, achieved_on: m.achievedOn })),
      { onConflict: "client_id,key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}
