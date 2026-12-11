import { plural } from "@/lib/format/plural";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheckIcon, UtensilsIcon } from "lucide-react";
import { HabitList } from "@/components/habits/habit-list";
import { StatsRow } from "@/components/ai/digest-card";
import { InstallPromptLoader } from "@/components/pwa/install-prompt-loader";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { TodayHero, type TodayHeroState } from "@/components/client/today-hero";
import { NewReviewCard } from "@/components/video/review-card";
import { NewMilestoneCard, QuickLogCard, SupportRow } from "@/components/honest/today-cards";
import { CalorieRing, MacroBar } from "@/components/nutrition/macro-widgets";
import { MetricsForm } from "@/components/progress/metrics-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getPendingCheckIn } from "@/lib/data/checkins";
import { loadNewReview } from "@/lib/data/video-watch";
import { listClientRequests } from "@/lib/data/requests";
import { todayList } from "@/lib/requests/rules";
import { getHabits } from "@/lib/data/habits";
import { getDayView } from "@/lib/data/nutrition";
import { getClientTraining } from "@/lib/data/training";
import type { DigestStats } from "@/lib/digests/types";
import { addDays, formatDMY, todayIn } from "@/lib/format/au";
import type { LogState } from "@/lib/honest/constants";
import { countedTitle, mergePrMilestones } from "@/lib/stats/merge-prs";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Today" };

export default async function ClientTodayPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const firstName = ctx.client.full_name.split(/\s+/)[0];

  const [training, day, habits, weighedToday, checkIn, digest, loggedToday, newMilestones, requests, review] = await Promise.all([
    getClientTraining(supabase, ctx.client.id, today),
    getDayView(supabase, ctx.client.id, today),
    getHabits(supabase, ctx.client.id, today),
    supabase.from("body_metrics").select("weight_kg").eq("client_id", ctx.client.id).eq("measured_on", today).maybeSingle(),
    getPendingCheckIn(supabase, ctx.client.id, today),
    // RLS only ever lets a client read a digest their coach has approved.
    supabase.from("weekly_digests").select("week_start, headline, wins, focus, stats, ai_assisted").eq("client_id", ctx.client.id).eq("status", "approved").gte("week_start", addDays(today, -20)).order("week_start", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("quick_logs").select("training, nutrition").eq("client_id", ctx.client.id).eq("log_date", today).maybeSingle(),
    supabase.from("milestones").select("key, title, achieved_on").eq("client_id", ctx.client.id).is("seen_at", null).gte("achieved_on", addDays(today, -14)).order("achieved_on", { ascending: false }).limit(50),
    listClientRequests(supabase, ctx.client.id),
    loadNewReview(supabase, ctx.client.id, ctx.user.id, `${addDays(today, -14)}T00:00:00Z`),
  ]);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

  const week = training.week;
  const nextDay = week?.days.find((d) => d.dayId === week.nextDayId);
  const t = day.targets;
  const total = day.totals.total;

  // The one thing to do now (see TodayHero): the workout if there is one, otherwise log the day.
  const logged = loggedToday.data !== null;
  const program = training.program;
  const hero: TodayHeroState =
    !program || !week
      ? { kind: "empty", title: "Start a workout", subtitle: `${ctx.coachName} hasn't assigned a program yet. You can still log one of your own.` }
      : week.phase === "not_started"
        ? { kind: "log", logged, title: `Your program starts ${formatDMY(program.startDate)}`, subtitle: "Until then, a quick log keeps the picture honest." }
        : week.phase === "finished"
          ? { kind: "log", logged, title: "You've finished this program", subtitle: `Ask ${ctx.coachName} what's next.` }
          : nextDay
            ? { kind: nextDay.state === "in_progress" ? ("resume" as const) : ("start" as const), dayId: nextDay.dayId, title: nextDay.name, subtitle: `${program.name} · week ${week.weekIndex + 1} of ${week.totalWeeks}` }
            : { kind: "log", logged, title: `All ${plural(week.days.length, "workout")} done this week`, subtitle: "Nice work. Log how today went, or take the rest." };

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hi {firstName}</h1>
        <p className="text-sm text-muted-foreground">{formatDMY(today)}</p>
      </div>

      <TodayHero state={hero} />

      {review ? <NewReviewCard review={review} coachName={ctx.coachName} /> : null}

      <InstallPromptLoader />

      {checkIn ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheckIcon className="size-5 text-primary" aria-hidden /> Your check-in is ready
            </CardTitle>
            <CardDescription>
              Ready when you are · about {plural(Math.max(2, Math.ceil(checkIn.questions.length * 0.4)), "minute")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/client/check-in" className={cn(buttonVariants({ variant: "outline" }), "h-12 w-full text-base")}>
              Start check-in
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <RequestsCard requests={todayList(requests)} today={today} coachName={ctx.coachName} />

      <NewMilestoneCard titles={mergePrMilestones((newMilestones.data ?? []).map((m) => ({ key: m.key, title: m.title, achievedOn: m.achieved_on }))).map((m) => countedTitle(m.title, m.count))} />

      {digest.data ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your week in review</CardTitle>
            <CardDescription>Week of {formatDMY(digest.data.week_start)} · from {ctx.coachName}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <p className="font-medium">{digest.data.headline}</p>
            <StatsRow stats={digest.data.stats as Partial<DigestStats>} />
            {strings(digest.data.wins).length > 0 ? (
              <ul className="list-disc space-y-1 pl-5">
                {strings(digest.data.wins).map((w, i) => (
                  <li key={`${i}-${w}`}>{w}</li>
                ))}
              </ul>
            ) : null}
            {strings(digest.data.focus).length > 0 ? <p className="text-muted-foreground">Next week: {strings(digest.data.focus).join(" · ")}</p> : null}
            {digest.data.ai_assisted ? <p className="text-xs text-muted-foreground">Drafted with AI help, then reviewed and sent by {ctx.coachName}.</p> : null}
          </CardContent>
        </Card>
      ) : null}

      {/* When the hero is already "Log today", this card would only repeat it. */}
      {hero.kind !== "log" || logged ? <QuickLogCard today={loggedToday.data ? { training: loggedToday.data.training as LogState | null, nutrition: loggedToday.data.nutrition as LogState | null } : null} coachName={ctx.coachName} secondary /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UtensilsIcon className="size-5 text-primary" aria-hidden /> Food
          </CardTitle>
          <CardDescription>{t ? `${day.dayType === "training" ? "Training" : "Rest"} day targets` : "Targets not set yet"}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-4">
            <CalorieRing eaten={total.kcal} target={t?.kcal ?? null} size={120} />
            <div className="grid min-w-0 flex-1 gap-3">
              <MacroBar label="Protein" eaten={total.proteinG} target={t?.proteinG ?? null} minimum />
              <MacroBar label="Carbs" eaten={total.carbsG} target={t?.carbsG ?? null} />
              <MacroBar label="Fat" eaten={total.fatG} target={t?.fatG ?? null} />
            </div>
          </div>
          <Link href="/client/food" className={cn(buttonVariants({ variant: "outline" }), "h-12 text-base")}>
            Log food
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Habits</CardTitle>
        </CardHeader>
        <CardContent>
          <HabitList habits={habits} date={today} />
        </CardContent>
      </Card>

      <SupportRow coachName={ctx.coachName} />

      {weighedToday.data?.weight_kg == null ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Log your weight</CardTitle>
            <CardDescription>It only takes a moment, and it helps your coach spot trends.</CardDescription>
          </CardHeader>
          <CardContent>
            <MetricsForm today={today} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
