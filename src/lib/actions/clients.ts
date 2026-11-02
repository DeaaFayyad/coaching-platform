"use server";

import { revalidatePath } from "next/cache";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { clientPrivateSchema, updateClientSchema } from "@/lib/validation/clients";

/** Edit the shared client record (name, goal, status, start date). RLS limits this to the owning coach. */
export const updateClient = formAction("updateClient", updateClientSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("clients")
    .update({
      full_name: input.full_name,
      goal_text: input.goal_text ?? null,
      goal_type: input.goal_type,
      start_date: input.start_date,
      status: input.status,
      height_cm: input.height_cm ?? null,
    })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new UserError("Client not found.");
  revalidatePath(`/coach/clients/${input.id}`);
  revalidatePath("/coach/clients");
  revalidatePath("/coach");
  return { message: "Saved." };
});

/** Edit coach-only notes, tags and renewal date. */
export const updateClientPrivate = formAction("updateClientPrivate", clientPrivateSchema, async (input) => {
  await requireCoach();
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from("client_private")
    .update({ notes: input.notes, tags: input.tags, renewal_date: input.renewal_date ?? null, ai_excluded: input.ai_excluded })
    .eq("client_id", input.client_id)
    .select("client_id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new UserError("Client not found.");
  // Switching AI off for a client also removes what the AI has already written about them.
  if (input.ai_excluded) await supabase.from("ai_insights").delete().eq("client_id", input.client_id);
  revalidatePath(`/coach/clients/${input.client_id}`);
  revalidatePath("/coach/clients");
  return { message: input.ai_excluded ? "Saved. AI is off for this client and its earlier summaries were deleted." : "Saved." };
});
