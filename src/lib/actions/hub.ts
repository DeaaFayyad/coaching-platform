"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireCoach, requireUser } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { celebrateSchema, markSeenSchema, pinNoteSchema, savePreferencesSchema, trackEventSchema } from "@/lib/validation/hub";

/** Whose hub is this: a client's own, or (for a coach) the client they named. The database decides whether they may. */
async function subject(clientId?: string): Promise<{ clientId: string; role: "client" | "coach" }> {
  const user = await requireUser();
  if (user.profile?.role === "client") return { clientId: (await requireClient()).client.id, role: "client" };
  await requireCoach();
  if (!clientId) throw new UserError("Choose a client.");
  return { clientId, role: "coach" };
}

/** Main goal, headline metrics and the quick-log reminder. Either the client or their coach may set these. */
export const savePreferences = jsonAction("savePreferences", savePreferencesSchema, async (input) => {
  const { clientId } = await subject(input.client_id);
  const supabase = await supabaseServer();
  const patch = {
    client_id: clientId,
    ...(input.main_goal !== undefined ? { main_goal: input.main_goal || null } : {}),
    ...(input.headline_metrics !== undefined ? { headline_metrics: input.headline_metrics } : {}),
    ...(input.quick_log_time !== undefined ? { quick_log_time: input.quick_log_time } : {}),
    ...(input.quick_log_nudges !== undefined ? { quick_log_nudges: input.quick_log_nudges } : {}),
  };
  const { error } = await supabase.from("hub_preferences").upsert(patch, { onConflict: "client_id" });
  if (error) rethrowDb(error, "Those settings couldn't be saved.");
  revalidatePath("/client/progress");
  revalidatePath(`/coach/clients/${clientId}`);
});

/** The client has looked at these milestones. */
export const markMilestonesSeen = jsonAction("markMilestonesSeen", markSeenSchema, async ({ keys }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("milestones").update({ seen_at: new Date().toISOString() }).eq("client_id", ctx.client.id).in("key", keys).is("seen_at", null);
  if (error) rethrowDb(error);
});

/** A short personal note on the client's hub. Replaces nothing: the newest one is the one shown. */
export const pinNote = jsonAction("pinNote", pinNoteSchema, async ({ client_id, body, milestone_key }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("hub_notes").insert({ client_id, coach_id: ctx.coach.id, body, milestone_key: milestone_key ?? null });
  if (error) rethrowDb(error, "You can't write to this client's hub.");
  revalidatePath(`/coach/clients/${client_id}`);
  revalidatePath("/client/progress");
});

/** Records that the coach congratulated the client on a milestone, so it leaves the coach's "to celebrate" list. */
export const celebrateMilestone = jsonAction("celebrateMilestone", celebrateSchema, async ({ client_id, key, sent }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("milestones").update({ celebrated_at: new Date().toISOString() }).eq("client_id", client_id).eq("key", key);
  if (error) rethrowDb(error);
  if (sent) await recordEvent("coach_congrats_sent", client_id);
  revalidatePath("/coach");
});

async function recordEvent(name: (typeof import("@/lib/validation/hub"))["EVENT_NAMES"][number], clientId: string | undefined, props: Record<string, string | number | boolean> = {}) {
  const supabase = await supabaseServer();
  // Best effort: a missed event must never get in anyone's way.
  await supabase.from("analytics_events").insert({ client_id: clientId ?? null, name, props });
}

/** Our own usage events (no third party). The details are small flat values the schema limits; never text anyone wrote. */
export const trackEvent = jsonAction("trackEvent", trackEventSchema, async ({ name, client_id, props }) => {
  const s = await subject(client_id).catch(() => null);
  if (!s) return;
  await recordEvent(name, s.clientId, props ?? {});
});
