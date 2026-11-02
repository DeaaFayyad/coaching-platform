"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { recordEvent } from "@/lib/analytics/record";
import { requireClient, requireCoach } from "@/lib/auth/session";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { recapCaptionSchema, recapIdSchema } from "@/lib/validation/recaps";

/** The coach rewords a draft's caption. The numbers are fixed by the database; only the words and the AI label can change. */
export const saveRecapCaption = jsonAction("saveRecapCaption", recapCaptionSchema, async ({ id, caption, ai_assisted }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("recaps").update({ caption, caption_ai: ai_assisted }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
  if (error) rethrowDb(error, "That recap wasn't found.");
  if (!data) throw new UserError("That recap isn't a draft any more.");
  revalidatePath("/coach");
});

/** Release makes it visible to the client and tells them. Nothing is shared outside the app: only the client can do that. */
export const releaseRecap = jsonAction("releaseRecap", recapIdSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("recaps").update({ status: "released" }).eq("id", id).eq("status", "draft").select("id, client_id, day_number").maybeSingle();
  if (error) rethrowDb(error, "That recap wasn't found.");
  if (!data) throw new UserError("That recap isn't a draft any more.");
  const { data: client } = await supabase.from("clients").select("profile_id").eq("id", data.client_id).maybeSingle();
  if (client?.profile_id) await createNotification(client.profile_id, notify.recapReady(data.day_number, data.id), { client_id: data.client_id });
  await recordEvent("recap_released", data.client_id, { day: data.day_number });
  revalidatePath("/coach");
  revalidatePath("/client", "layout");
});

export const discardRecap = jsonAction("discardRecap", recapIdSchema, async ({ id }) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("recaps").update({ status: "discarded" }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
  if (error) rethrowDb(error, "That recap wasn't found.");
  if (!data) throw new UserError("That recap isn't a draft any more.");
  revalidatePath("/coach");
});

/**
 * The client shared (or saved to share) their recap. All that is recorded is that it happened: not what they included,
 * not where it went, and not whether it had their photos or weight on it. The coach can see how many times, nothing more.
 */
export const recordRecapShare = jsonAction("recordRecapShare", recapIdSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("recap_shares").insert({ recap_id: id, client_id: ctx.client.id });
  if (error) rethrowDb(error, "That recap isn't available.");
  await recordEvent("recap_shared", ctx.client.id);
});
