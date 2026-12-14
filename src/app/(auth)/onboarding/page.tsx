import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/auth-forms";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { demoMode, isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set up your coaching space" };

export default async function OnboardingPage() {
  // Accounts and passwords are fixed in the public demo.
  if (demoMode()) redirect("/login");
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.profile) redirect(homeFor(user));

  // Sign-up hints only (display-only): never used for authorisation.
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const meta = (data.user?.user_metadata ?? {}) as { full_name?: unknown; business_name?: unknown };
  const asText = (v: unknown) => (typeof v === "string" ? v : undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Set up your coaching space</CardTitle>
        <CardDescription>One last step before you add your first client.</CardDescription>
      </CardHeader>
      <CardContent>
        <OnboardingForm defaultName={asText(meta.full_name)} defaultBusiness={asText(meta.business_name)} />
      </CardContent>
    </Card>
  );
}
