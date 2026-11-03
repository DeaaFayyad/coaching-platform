"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach } from "@/lib/auth/session";
import { getProgressionSuggestions } from "@/lib/data/progression";
import { todayIn } from "@/lib/format/au";
import { targetRowIds } from "@/lib/training/progression";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { progressionDecisionSchema } from "@/lib/validation/training";

/**
 * The coach's answer to a "ready to add weight?" suggestion. Approving is checked against the client's sets again here (a stale page
 * cannot apply something that no longer holds) and then sets that lift's target in the plan, this week and every later one. Nothing
 * is ever applied without this call.
 */
export const decideProgression = jsonAction("decideProgression", progressionDecisionSchema, async ({ client_id, key, decision }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();

  if (decision === "approved") {
    const { suggestions, fromWeek, tree } = await getProgressionSuggestions(supabase, client_id, todayIn(ctx.profile.timezone));
    const found = suggestions.find((s) => s.key === key);
    if (!found || !tree) throw new UserError("That suggestion no longer applies. Refresh to see what's current.");
    const ids = targetRowIds(tree, fromWeek, found.exerciseId);
    if (ids.length === 0) throw new UserError("That lift isn't in the plan any more.");
    const { error: updateError } = await supabase.from("program_exercises").update({ target_load_kg: found.toKg }).in("id", ids);
    if (updateError) rethrowDb(updateError, "We couldn't update the plan.");
  }

  const { error } = await supabase.from("progression_decisions").upsert({ coach_id: ctx.coach.id, client_id, key, decision });
  if (error) rethrowDb(error);
  revalidatePath(`/coach/clients/${client_id}`);
  revalidatePath("/client/train");
  return { key };
});
