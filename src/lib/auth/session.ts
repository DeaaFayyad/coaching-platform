import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Tables } from "@/lib/db/types";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  email: string | null;
  /** Null until onboarding/invite acceptance has created a profile. */
  profile: Tables<"profiles"> | null;
}

/** The verified signed-in user for this request (deduplicated per request). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", claims.sub).maybeSingle();
  return { id: claims.sub, email: (claims.email as string | undefined) ?? null, profile };
});

/** Where a signed-in user belongs. */
export function homeFor(user: CurrentUser): string {
  if (!user.profile) return "/onboarding";
  return user.profile.role === "coach" ? "/coach" : "/client";
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export interface CoachContext {
  user: CurrentUser;
  profile: Tables<"profiles">;
  coach: Tables<"coaches">;
}

export const requireCoach = cache(async (): Promise<CoachContext> => {
  const user = await requireUser();
  if (!user.profile) redirect("/onboarding");
  if (user.profile.role !== "coach") redirect("/client");
  const supabase = await createClient();
  const { data: coach } = await supabase.from("coaches").select("*").eq("id", user.id).maybeSingle();
  if (!coach) redirect("/onboarding");
  return { user, profile: user.profile, coach };
});

export interface ClientContext {
  user: CurrentUser;
  profile: Tables<"profiles">;
  client: Tables<"clients">;
  coach: Pick<Tables<"coaches">, "id" | "business_name" | "short_name" | "brand_colour" | "logo_path">;
  coachName: string;
}

export const requireClient = cache(async (): Promise<ClientContext> => {
  const user = await requireUser();
  if (!user.profile) redirect("/onboarding");
  if (user.profile.role !== "client") redirect("/coach");
  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("*").eq("profile_id", user.id).maybeSingle();
  if (!client) redirect("/login");
  const { data: coach } = await supabase
    .from("coaches")
    .select("id, business_name, short_name, brand_colour, logo_path")
    .eq("id", client.coach_id)
    .maybeSingle();
  if (!coach) redirect("/login");
  const { data: coachProfile } = await supabase.from("profiles").select("full_name").eq("id", coach.id).maybeSingle();
  return {
    user,
    profile: user.profile,
    client,
    coach,
    coachName: coach.business_name || coachProfile?.full_name || "Your coach",
  };
});
