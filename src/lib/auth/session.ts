import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Tables } from "@/lib/db/types";
import { isDemoEmail } from "@/lib/demo/constants";
import { demoMode, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  email: string | null;
  /** Null until onboarding/invite acceptance has created a profile. */
  profile: Tables<"profiles"> | null;
}

/** Who the verified token says is signed in, with no database read (deduplicated per request). */
const getVerifiedClaims = cache(async (): Promise<{ id: string; email: string | null } | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const email = (claims.email as string | undefined) ?? null;
  // The public demo has no business with anyone but its seeded people, however a session was obtained.
  if (demoMode() && !isDemoEmail(email)) return null;
  return { id: claims.sub, email };
});

/** The verified signed-in user for this request (deduplicated per request). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const claims = await getVerifiedClaims();
  if (!claims) return null;
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", claims.id).maybeSingle();
  return { id: claims.id, email: claims.email, profile };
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
  // The profile and the coach row are both keyed by the signed-in user's id, so they are read together: every database call
  // costs a full round trip, and this runs before anything else on every coach page.
  const claims = await getVerifiedClaims();
  if (!claims) redirect("/login");
  const supabase = await createClient();
  const [user, { data: coach }] = await Promise.all([requireUser(), supabase.from("coaches").select("*").eq("id", claims.id).maybeSingle()]);
  if (!user.profile) redirect("/onboarding");
  if (user.profile.role !== "coach") redirect("/client");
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
  // One round trip for all of it (this runs before anything else on every client page): the profile, and the client row with
  // their coach and the coach's name joined on. Each table is still read under the client's own row-level security.
  const claims = await getVerifiedClaims();
  if (!claims) redirect("/login");
  const supabase = await createClient();
  const [user, { data: row }] = await Promise.all([
    requireUser(),
    supabase
      .from("clients")
      .select("*, coach:coaches!clients_coach_id_fkey(id, business_name, short_name, brand_colour, logo_path, profile:profiles!coaches_id_fkey(full_name))")
      .eq("profile_id", claims.id)
      .maybeSingle(),
  ]);
  if (!user.profile) redirect("/onboarding");
  if (user.profile.role !== "client") redirect("/coach");
  if (!row) redirect("/login");
  const { coach: joined, ...client } = row;
  if (!joined) redirect("/login");
  const { profile: coachProfile, ...coach } = joined;
  return {
    user,
    profile: user.profile,
    client,
    coach,
    coachName: coach.business_name || coachProfile?.full_name || "Your coach",
  };
});
