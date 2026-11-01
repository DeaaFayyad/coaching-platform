"use server";

import { revalidatePath } from "next/cache";
import { formAction, UserError } from "@/lib/actions/safe-action";
import { requireCoach, requireUser } from "@/lib/auth/session";
import { createClient as supabaseServer } from "@/lib/supabase/server";
import { updateBrandingSchema, updateProfileSchema } from "@/lib/validation/account";

/** Display name and timezone. Role, email and consent are immutable to users (database triggers). */
export const updateProfile = formAction("updateProfile", updateProfileSchema, async ({ full_name, timezone }) => {
  const user = await requireUser();
  if (!user.profile) throw new UserError("Finish setting up your account first.");
  const supabase = await supabaseServer();
  const { error } = await supabase.from("profiles").update({ full_name, timezone }).eq("id", user.id);
  if (error) throw error;
  revalidatePath("/", "layout");
  return { message: "Saved." };
});

/** Business name and brand colour shown to a coach's clients. */
export const updateBranding = formAction("updateBranding", updateBrandingSchema, async ({ business_name, brand_colour }) => {
  const ctx = await requireCoach();
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("coaches")
    .update({ business_name: business_name ?? null, brand_colour: brand_colour.toLowerCase() })
    .eq("id", ctx.coach.id);
  if (error) throw error;
  revalidatePath("/", "layout");
  return { message: "Saved." };
});
