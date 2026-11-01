"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient, requireUser } from "@/lib/auth/session";
import { todayIn } from "@/lib/format/au";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { isPlausibleLogDate } from "@/lib/validation/common";
import { createHabitSchema, logHabitSchema, updateHabitSchema } from "@/lib/validation/nutrition";

const PRESET: Record<string, { target: number | null; unit: string | null }> = {
  steps: { target: 10000, unit: "steps" },
  sleep_hours: { target: 8, unit: "h" },
  custom_check: { target: null, unit: null },
  custom_count: { target: null, unit: null },
};

/** A coach sets habits up for a client; a client can add their own. RLS decides who may do what. */
export const createHabit = formAction("createHabit", createHabitSchema, async (input) => {
  const user = await requireUser();
  if (!user.profile) throw new UserError("Finish setting up your account first.");
  const clientId = user.profile.role === "client" ? (await requireClient()).client.id : input.client_id;
  if (!clientId) throw new UserError("Choose a client.");
  const preset = PRESET[input.kind];
  const supabase = await supabaseServer();
  const { error } = await supabase.from("habits").insert({
    client_id: clientId,
    name: input.name,
    kind: input.kind,
    target: input.target ?? preset.target,
    unit: input.unit ?? preset.unit,
  });
  if (error) rethrowDb(error, "That client wasn't found.");
  revalidatePath(`/coach/clients/${clientId}`);
  revalidatePath("/client", "layout");
  return { message: "Habit added." };
});

export const updateHabit = formAction("updateHabit", updateHabitSchema, async ({ id, name, target, active }) => {
  await requireUser();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("habits").update({ name, target: target ?? null, active }).eq("id", id).select("id, client_id").maybeSingle();
  if (error) rethrowDb(error);
  if (!data) throw new UserError("That habit wasn't found.");
  revalidatePath(`/coach/clients/${data.client_id}`);
  revalidatePath("/client", "layout");
  return { message: "Saved." };
});

export const logHabit = jsonAction("logHabit", logHabitSchema, async ({ habit_id, date, value }) => {
  const ctx = await requireClient();
  if (!isPlausibleLogDate(date, todayIn(ctx.profile.timezone))) throw new UserError("That date isn't available for logging.");
  const supabase = await supabaseServer();
  const { error } = await supabase.from("habit_logs").upsert({ habit_id, client_id: ctx.client.id, log_date: date, value }, { onConflict: "habit_id,log_date" });
  if (error) rethrowDb(error, "That habit wasn't found.");
  revalidatePath("/client", "layout");
  revalidatePath(`/coach/clients/${ctx.client.id}`);
});
