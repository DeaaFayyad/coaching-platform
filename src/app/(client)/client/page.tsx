import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheckIcon, ChevronRightIcon, DumbbellIcon, UtensilsIcon } from "lucide-react";
import { HabitList } from "@/components/habits/habit-list";
import { StatsRow } from "@/components/ai/digest-card";
import { InstallPromptLoader } from "@/components/pwa/install-prompt-loader";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { StartSessionButton } from "@/components/client/start-session-button";
import { NewMilestoneCard, QuickLogCard, SupportRow } from "@/components/honest/today-cards";
import { CalorieRing, MacroBar } from "@/components/nutrition/macro-widgets";
import { MetricsForm } from "@/components/progress/metrics-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getPendingCheckIn } from "@/lib/data/checkins";
import { listClientRequests } from "@/lib/data/requests";
import { todayList } from "@/lib/requests/rules";
import { getHabits } from "@/lib/data/habits";
import { getDayView } from "@/lib/data/nutrition";
import { getClientTraining } from "@/lib/data/training";
import type { DigestStats } from "@/lib/digests/types";
import { addDays, formatDMY, todayIn } from "@/lib/format/au";
import type { LogState } from "@/lib/honest/constants";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Today" };

export default async function ClientTodayPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const firstName = ctx.client.full_name.split(/\s+/)[0];

  const [training, day, habits, weighedToday, checkIn, digest, loggedToday, newMilestones, requests] = await Promise.all([
    getClientTraining(supabase, ctx.client.id, today),
    getDayView(supabase, ctx.client.id, today),
    getHabits(supabase, ctx.client.id, today),
    supabase.from("body_metrics").select("weight_kg").eq("client_id", ctx.client.id).eq("measured_on", today).maybeSingle(),
    getPendingCheckIn(supabase, ctx.client.id, today),
    // RLS only ever lets a client read a digest their coach has approved.
    supabase.from("weekly_digests").select("week_start, headline, wins, focus, stats, ai_assisted").eq("client_id", ctx.client.id).eq("status", "approved").gte("week_start", addDays(today, -20)).order("week_start", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("quick_logs").select("training, nutrition").eq("client_id", ctx.client.id).eq("log_date", today).maybeSingle(),
    supabase.from("milestones").select("title").eq("client_id", ctx.client.id).is("seen_at", null).order("achieved_on", { ascending: false }).limit(3),
    listClientRequests(supabase, ctx.client.id),
  ]);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

  const week = training.week;
  const nextDay = week?.days.find((d) => d.dayId === week.nextDayId);
  const t = day.targets;
  const total = day.totals.total;

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hi {firstName}</h1>
        <p className="text-sm text-muted-foreground">{formatDMY(today)}</p>
      </div>

      <InstallPromptLoader />

      {checkIn ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheckIcon className="size-5 text-primary" aria-hidden /> Your check-in is ready
            </CardTitle>
            <CardDescription>
              Ready when you are · about {Math.max(2, Math.ceil(checkIn.questions.length * 0.4))} minutes
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/client/check-in" className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              Start check-in
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <RequestsCard requests={todayList(requests)} today={today} coachName={ctx.coachName} />

      <NewMilestoneCard titles={(newMilestones.data ?? []).map((m) => m.title)} />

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
                {strings(digest.data.wins).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
            {strings(digest.data.focus).length > 0 ? <p className="text-muted-foreground">Next week: {strings(digest.data.focus).join(" · ")}</p> : null}
            {digest.data.ai_assisted ? <p className="text-xs text-muted-foreground">Drafted with AI help, then reviewed and sent by {ctx.coachName}.</p> : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <DumbbellIcon className="size-5 text-primary" aria-hidden /> Today&apos;s workout
          </CardTitle>
          <CardDescription>
            {training.program && week ? `${training.program.name}${week.phase === "active" ? ` · week ${week.weekIndex + 1} of ${week.totalWeeks}` : ""}` : "No program yet"}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!training.program || !week ? (
            <p className="text-sm text-muted-foreground">{ctx.coachName} hasn&apos;t assigned a program yet. You can still log your own workout.</p>
          ) : week.phase === "not_started" ? (
            <p className="text-sm text-muted-foreground">Your program starts on {formatDMY(training.program.startDate)}.</p>
          ) : week.phase === "finished" ? (
            <p className="text-sm text-muted-foreground">You&apos;ve finished this program. Ask {ctx.coachName} what&apos;s next.</p>
          ) : nextDay ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-semibold">{nextDay.name}</p>
                <Badge variant="secondary">{nextDay.state === "due_today" ? "Today" : nextDay.state === "in_progress" ? "In progress" : nextDay.state === "missed" ? "Ready when you are" : "Up next"}</Badge>
              </div>
              <StartSessionButton dayId={nextDay.dayId}>{nextDay.state === "in_progress" ? "Resume workout" : "Start workout"}</StartSessionButton>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">All {week.days.length} workouts done this week. Nice work!</p>
          )}
          <Link href="/client/train" className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
            See your week <ChevronRightIcon className="size-4" aria-hidden />
          </Link>
        </CardContent>
      </Card>

      <QuickLogCard today={loggedToday.data ? { training: loggedToday.data.training as LogState | null, nutrition: loggedToday.data.nutrition as LogState | null } : null} coachName={ctx.coachName} />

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
          <Link href="/client/food" className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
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
