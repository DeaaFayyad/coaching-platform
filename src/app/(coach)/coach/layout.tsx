import { CoachShell } from "@/components/coach/shell";
import { requireCoach } from "@/lib/auth/session";
import { appName } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCoach();
  const supabase = await createClient();
  const { data: clients } = await supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(500);

  return (
    <CoachShell appName={appName()} displayName={ctx.coach.business_name || ctx.profile.full_name} clients={clients ?? []}>
      {children}
    </CoachShell>
  );
}
