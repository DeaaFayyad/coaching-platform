import { plural } from "@/lib/format/plural";
import type { Metadata } from "next";
import { CalendarCheckIcon, PlayIcon } from "lucide-react";
import Link from "next/link";
import { CheckInWizardLoader } from "@/components/client/check-in-wizard-loader";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { WeekSummaryCard } from "@/components/honest/week-summary-card";
import { getPendingCheckIn, listClientCheckIns } from "@/lib/data/checkins";
import { getWeekSummary } from "@/lib/data/honest";
import { loadReviewsByCheckIn } from "@/lib/data/video-watch";
import { listClientRequests } from "@/lib/data/requests";
import { getClientTraining } from "@/lib/data/training";
import { checkInList } from "@/lib/requests/rules";
import { prefillAnswers } from "@/lib/honest/specifics";
import { formatDMY, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Check-in" };

export default async function ClientCheckInPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const [pending, history, requests] = await Promise.all([getPendingCheckIn(supabase, ctx.client.id, today), listClientCheckIns(supabase, ctx.client.id, 12), listClientRequests(supabase, ctx.client.id)]);
  const reviews = await loadReviewsByCheckIn(supabase, history.map((h) => h.id));
  // What the app already knows about their week, so they do not have to remember it (and can correct it).
  const week = pending ? await getClientTraining(supabase, ctx.client.id, today).then((t) => t.week) : null;
  const summary = pending ? await getWeekSummary(supabase, { clientId: ctx.client.id, today, plannedSessions: week?.phase === "active" ? week.days.length : 0 }) : null;

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{pending ? pending.formName : "Check-in"}</h1>
        {pending ? (
          <p className="text-sm text-muted-foreground">
            Ready when you are · about {plural(Math.max(2, Math.ceil(pending.questions.length * 0.4)), "minute")}
          </p>
        ) : null}
      </div>

      {/* Requests the coach wanted to come with the check-in, not interrupt a workout. */}
      <RequestsCard requests={checkInList(requests)} today={today} coachName={ctx.coachName} surface="check_in" heading="Your coach also asked" allHref={null} />

      {pending && summary ? <WeekSummaryCard lines={summary.lines} coachName={ctx.coachName} /> : null}

      {pending ? (
        <CheckInWizardLoader
          checkInId={pending.id}
          clientId={ctx.client.id}
          coachName={ctx.coachName}
          questions={pending.questions}
          today={today}
          initialAnswers={prefillAnswers(pending.questions, { latestWeightKg: summary?.latestWeightKg ?? null })}
        />
      ) : (
        <EmptyState icon={CalendarCheckIcon} title="You're all caught up" description={`Nothing is waiting right now. When ${ctx.coachName} sends your next check-in you'll get a notification.`} />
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
                  <span className="mr-auto">{formatDMY(h.dueOn)}</span>
                  {reviews.has(h.id) ? (
                    <Link href={`/client/reviews/${reviews.get(h.id)}`} className="inline-flex min-h-11 items-center gap-1 font-medium underline-offset-4 hover:underline">
                      <PlayIcon className="size-3.5" aria-hidden /> Watch review
                    </Link>
                  ) : null}
                  {h.state === "submitted" ? (
                    <Badge variant={h.reviewStatus === "new" ? "secondary" : "outline"}>{h.reviewStatus === "new" ? "Sent" : "Read by your coach"}</Badge>
                  ) : h.state === "missed" ? (
                    <Badge variant="outline">Not sent</Badge>
                  ) : (
                    <Badge>Ready when you are</Badge>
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
