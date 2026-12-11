import { CoachShell } from "@/components/coach/shell";
import { BrandScope } from "@/components/ds/brand-scope";
import { RecorderProvider } from "@/components/video/recorder-provider";
import { requireCoach } from "@/lib/auth/session";
import { inboxCounts } from "@/lib/data/checkins";
import { countToReview } from "@/lib/data/requests";
import { unreadMessageCount } from "@/lib/data/messages";
import { listNotifications } from "@/lib/data/notifications";
import { appName } from "@/lib/env";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // Row-level security scopes all of these to the signed-in coach, so none of them waits for the sign-in lookup; only the
  // inbox badge needs the coach's time zone, and that follows. (Every database call is a full round trip, and this layout is
  // what the first byte of every coach page waits for.)
  const [ctx, [{ data: clients }, notifications, unreadMessages, requestsToReview]] = await Promise.all([
    requireCoach(),
    Promise.all([
      supabase.from("clients").select("id, full_name").neq("status", "archived").order("full_name").limit(500),
      listNotifications(supabase),
      unreadMessageCount(supabase, "coach"),
      countToReview(supabase),
    ]),
  ]);
  const counts = await inboxCounts(supabase, todayIn(ctx.profile.timezone));

  return (
    <BrandScope colour={ctx.coach.brand_colour} className="contents">
      <RecorderProvider>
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
      </RecorderProvider>
    </BrandScope>
  );
}
