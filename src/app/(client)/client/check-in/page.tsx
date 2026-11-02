import type { Metadata } from "next";
import { CalendarCheckIcon } from "lucide-react";
import { CheckInWizardLoader } from "@/components/client/check-in-wizard-loader";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getPendingCheckIn, listClientCheckIns } from "@/lib/data/checkins";
import { formatDMY, relativeDayLabel, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Check-in" };

export default async function ClientCheckInPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const [pending, history] = await Promise.all([getPendingCheckIn(supabase, ctx.client.id, today), listClientCheckIns(supabase, ctx.client.id, 12)]);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{pending ? pending.formName : "Check-in"}</h1>
        {pending ? (
          <p className="text-sm text-muted-foreground">
            Due {relativeDayLabel(pending.dueOn, today).toLowerCase()} · about {Math.max(2, Math.ceil(pending.questions.length * 0.4))} minutes
          </p>
        ) : null}
      </div>

      {pending ? (
        <CheckInWizardLoader checkInId={pending.id} clientId={ctx.client.id} coachName={ctx.coachName} questions={pending.questions} today={today} />
      ) : (
        <EmptyState icon={CalendarCheckIcon} title="You're all caught up" description={`Nothing is due right now. When ${ctx.coachName} sends your next check-in you'll get a notification.`} />
      )}

      {history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Past check-ins</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <span>{formatDMY(h.dueOn)}</span>
                  {h.state === "submitted" ? (
                    <Badge variant={h.reviewStatus === "new" ? "secondary" : "outline"}>{h.reviewStatus === "new" ? "Sent" : "Read by your coach"}</Badge>
                  ) : h.state === "missed" ? (
                    <Badge variant="destructive">Missed</Badge>
                  ) : (
                    <Badge>To do</Badge>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
