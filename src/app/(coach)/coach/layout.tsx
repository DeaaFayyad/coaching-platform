import { CoachShell } from "@/components/coach/shell";
import { BrandScope } from "@/components/ds/brand-scope";
import { requireCoach } from "@/lib/auth/session";
import { inboxCounts } from "@/lib/data/checkins";
import { countToReview } from "@/lib/data/requests";
import { unreadMessageCount } from "@/lib/data/messages";
import { listNotifications } from "@/lib/data/notifications";
import { appName } from "@/lib/env";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCoach();
  const supabase = await createClient();
  const [{ data: clients }, notifications, counts, unreadMessages, requestsToReview] = await Promise.all([
    supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(500),
    listNotifications(supabase),
    inboxCounts(supabase, todayIn(ctx.profile.timezone)),
    unreadMessageCount(supabase, "coach"),
    countToReview(supabase),
  ]);

  return (
    <BrandScope colour={ctx.coach.brand_colour} className="contents">
      <CoachShell
        appName={appName()}
        displayName={ctx.coach.business_name || ctx.profile.full_name}
        userId={ctx.user.id}
        clients={clients ?? []}
        notifications={notifications}
        badges={{ inbox: counts.new + counts.followUp, messages: unreadMessages, requests: requestsToReview }}
      >
        {children}
      </CoachShell>
    </BrandScope>
  );
}
