"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { createRuntime, getAiSettings } from "@/lib/ai/runtime";
import { requireCoach } from "@/lib/auth/session";
import { toJson } from "@/lib/db/json";
import { createDigestDrafts } from "@/lib/digests/draft";
import { digestSendWarnings, digestWeekFor, type DigestStats } from "@/lib/digests/types";
import { todayIn } from "@/lib/format/au";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { approveDigestSchema, digestIdSchema, rateSchema, saveDigestSchema } from "@/lib/validation/ai";
import { emptySchema } from "@/lib/validation/checkins";

/**
 * A digest only ever reaches a client through `approveDigest`, which is a human action by the coach. The AI code can
 * draft the words (lib/digests/draft.ts) but cannot import this file (D-095).
 */
export const generateDigests = jsonAction("generateDigests", emptySchema, async () => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const settings = await getAiSettings(db, ctx.coach.id);
  const counts = await createDigestDrafts(db, ctx.coach.id, digestWeekFor(todayIn(ctx.profile.timezone)), settings.enabled ? createRuntime(db, ctx.coach.id, settings) : null);
  revalidatePath("/coach/digests");
  return counts;
});

export const saveDigest = jsonAction("saveDigest", saveDigestSchema, async ({ id, headline, wins, focus }) => {
  await requireCoach();
  const { data, error } = await (await supabaseServer()).from("weekly_digests").update({ headline, wins: toJson(wins), focus: toJson(focus) }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
  if (error) rethrowDb(error, "That digest wasn't found.");
  if (!data) throw new UserError("Only a draft can be edited.");
  revalidatePath("/coach/digests");
});

export const approveDigest = jsonAction("approveDigest", approveDigestSchema, async ({ id, confirm_send }) => {
  const ctx = await requireCoach();
  const db = await supabaseServer();
  const { data: draft, error: readError } = await db.from("weekly_digests").select("headline, wins, focus, stats, status").eq("id", id).maybeSingle();
  if (readError) rethrowDb(readError, "That digest wasn't found.");
  if (!draft || draft.status !== "draft") throw new UserError("Only a draft can be approved.");
  if (draft.headline.trim() === "") throw new UserError("Add a headline before sending.");
  // An empty or all-zeros summary is a decision, not an accident: the page asks first and says so here.
  const warnings = digestSendWarnings({ headline: draft.headline, wins: strings(draft.wins), focus: strings(draft.focus) }, (draft.stats ?? {}) as Partial<DigestStats>);
  if (warnings.length > 0 && !confirm_send) throw new UserError(`Check before sending: ${warnings.join(" ")}`);

  const { data, error } = await db.from("weekly_digests").update({ status: "approved" }).eq("id", id).eq("status", "draft").select("id, client_id").maybeSingle();
  if (error) rethrowDb(error, "That digest wasn't found.");
  if (!data) throw new UserError("Only a draft can be approved.");
  const { data: client } = await db.from("clients").select("profile_id").eq("id", data.client_id).maybeSingle();
  if (client?.profile_id) await createNotification(client.profile_id, notify.digestReady(ctx.coach.business_name || ctx.profile.full_name), { digest_id: id });
  revalidatePath("/coach/digests");
  revalidatePath("/client", "layout");
});

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Discard a draft, or retract one that was already sent (it disappears from the client's app). */
export const discardDigest = jsonAction("discardDigest", digestIdSchema, async ({ id }) => {
  await requireCoach();
  const { data, error } = await (await supabaseServer()).from("weekly_digests").update({ status: "discarded" }).eq("id", id).neq("status", "discarded").select("id").maybeSingle();
  if (error) rethrowDb(error, "That digest wasn't found.");
  if (!data) throw new UserError("That digest wasn't found.");
  revalidatePath("/coach/digests");
  revalidatePath("/client", "layout");
});

export const rateDigest = jsonAction("rateDigest", rateSchema, async ({ id, rating }) => {
  await requireCoach();
  const { error } = await (await supabaseServer()).from("weekly_digests").update({ feedback: rating === 0 ? null : rating }).eq("id", id);
  if (error) rethrowDb(error, "That digest wasn't found.");
});
