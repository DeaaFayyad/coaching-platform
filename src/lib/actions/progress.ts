"use server";

import { revalidatePath } from "next/cache";
import { rethrowDb } from "@/lib/actions/db-errors";
import { formAction, jsonAction, UserError } from "@/lib/actions/safe-action";
import { requireClient } from "@/lib/auth/session";
import { PHOTO_BUCKET } from "@/lib/data/progress-constants";
import { todayIn } from "@/lib/format/au";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { isPlausibleLogDate } from "@/lib/validation/common";
import { deleteMetricSchema, deletePhotoSchema, logMetricsSchema, registerPhotoSchema } from "@/lib/validation/nutrition";

/** Log weight and/or measurements for a day. Logging the same day again updates only the fields provided. */
export const logMetrics = formAction("logMetrics", logMetricsSchema, async (input) => {
  const ctx = await requireClient();
  if (!isPlausibleLogDate(input.measured_on, todayIn(ctx.profile.timezone))) throw new UserError("That date isn't available for logging.", { measured_on: ["Pick today or an earlier date"] });
  const supabase = await supabaseServer();
  const { error } = await supabase.from("body_metrics").upsert(
    {
      client_id: ctx.client.id,
      measured_on: input.measured_on,
      weight_kg: input.weight_kg,
      body_fat_pct: input.body_fat_pct,
      waist_cm: input.waist_cm,
      hips_cm: input.hips_cm,
      chest_cm: input.chest_cm,
      arm_cm: input.arm_cm,
      thigh_cm: input.thigh_cm,
      notes: input.notes,
    },
    { onConflict: "client_id,measured_on" },
  );
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
  revalidatePath(`/coach/clients/${ctx.client.id}`);
  return { message: "Saved." };
});

export const deleteMetric = formAction("deleteMetric", deleteMetricSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { error } = await supabase.from("body_metrics").delete().eq("id", id).eq("client_id", ctx.client.id);
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
  return { message: "Removed." };
});

/**
 * Called after the browser has uploaded a (re-encoded, EXIF-free) image straight to the private bucket.
 * The path must be inside the client's own folder; the database and storage policies enforce that too.
 */
export const registerPhoto = jsonAction("registerPhoto", registerPhotoSchema, async ({ path, pose, taken_on }) => {
  const ctx = await requireClient();
  if (!path.toLowerCase().startsWith(`${ctx.client.id}/`)) throw new UserError("That upload isn't yours.");
  if (!isPlausibleLogDate(taken_on, todayIn(ctx.profile.timezone))) throw new UserError("That date isn't available for logging.");
  const supabase = await supabaseServer();
  const { data: exists } = await supabase.storage.from(PHOTO_BUCKET).exists(path);
  if (!exists) throw new UserError("The upload didn't finish. Please try again.");
  const { data, error } = await supabase.from("progress_photos").insert({ client_id: ctx.client.id, taken_on, pose, storage_path: path }).select("id").single();
  if (error) rethrowDb(error);
  revalidatePath("/client", "layout");
  revalidatePath(`/coach/clients/${ctx.client.id}`);
  return { id: data.id };
});

export const deletePhoto = formAction("deletePhoto", deletePhotoSchema, async ({ id }) => {
  const ctx = await requireClient();
  const supabase = await supabaseServer();
  const { data: photo, error } = await supabase.from("progress_photos").select("id, storage_path").eq("id", id).eq("client_id", ctx.client.id).maybeSingle();
  if (error) rethrowDb(error);
  if (!photo) throw new UserError("That photo wasn't found.");
  await supabase.storage.from(PHOTO_BUCKET).remove([photo.storage_path]);
  const { error: delError } = await supabase.from("progress_photos").delete().eq("id", id);
  if (delError) rethrowDb(delError);
  revalidatePath("/client", "layout");
  return { message: "Photo deleted." };
});
