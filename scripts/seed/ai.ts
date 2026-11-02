/**
 * Phase 5 demo data: the demo coach has already switched AI on (synthetic clients on @example.com, so there is no real
 * data to protect), and any earlier AI outputs and digests for the demo clients are cleared so a reseed starts clean.
 * Whether AI actually runs depends on the environment: set AI_PROVIDER=mock for the offline demo, or an ANTHROPIC_API_KEY.
 */
import type { IdentityResult } from "./identity";
import type { SeedContext } from "./types";

export async function seedAi({ admin }: SeedContext, identity: IdentityResult): Promise<void> {
  const clientIds = Object.values(identity.clients).map((c) => c.clientId);
  const wipe = async (run: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await run;
    if (error) throw new Error(error.message);
  };
  await wipe(admin.from("ai_insights").delete().in("client_id", clientIds));
  await wipe(admin.from("ai_insights").delete().eq("coach_id", identity.coachId).is("client_id", null));
  await wipe(admin.from("weekly_digests").delete().in("client_id", clientIds));
  await wipe(admin.from("ai_usage").delete().eq("coach_id", identity.coachId));
  await wipe(admin.from("coach_settings").upsert({ coach_id: identity.coachId, ai_enabled: true, ai_disclosed_at: new Date().toISOString(), digests_enabled: true }, { onConflict: "coach_id" }));
  console.log("    AI switched on for the demo coach (set AI_PROVIDER=mock for the offline demo)");
}
