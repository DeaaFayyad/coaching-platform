import { plural } from "@/lib/format/plural";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDaysIcon, ChevronRightIcon, DumbbellIcon, TrophyIcon } from "lucide-react";
import { StartSessionButton } from "@/components/client/start-session-button";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getClientTraining } from "@/lib/data/training";
import { formatDMY, WEEKDAY_NAMES, weekdayMon0, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { describeRecord } from "@/lib/training/pr";
import type { DayState } from "@/lib/training/schedule";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Train" };

const STATE_LABEL: Record<DayState, string> = {
  done: "Done",
  due_today: "Today",
  in_progress: "In progress",
  missed: "Ready when you are",
  upcoming: "Up next",
};

export default async function TrainPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const training = await getClientTraining(supabase, ctx.client.id, today);
  const { program, tree, week, recent, recentPrs } = training;

  const exerciseCount = new Map(tree?.weeks.flatMap((w) => w.days.map((d) => [d.id, d.exercises.length] as const)) ?? []);

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Train</h1>

      {!program || !week ? (
        <EmptyState
          icon={DumbbellIcon}
          title="No program yet"
          description={`${ctx.coachName} hasn't assigned you a program. You can still log a workout of your own.`}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{program.name}</CardTitle>
            <CardDescription>
              {week.phase === "not_started"
                ? `Starts ${formatDMY(program.startDate)}`
                : week.phase === "finished"
                  ? "You've finished this program. Ask your coach what's next."
                  : `Week ${week.weekIndex + 1} of ${week.totalWeeks} · ${week.doneCount} of ${week.days.length} done`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {week.days.length === 0 ? <p className="text-sm text-muted-foreground">This week is a rest week. Enjoy it.</p> : null}
            {week.days.map((day) => {
              const highlighted = day.dayId === week.nextDayId && day.state !== "done";
              return (
                <div key={day.dayId} className={cn("grid gap-3 rounded-xl border p-4", highlighted && "border-primary ring-1 ring-primary/40")}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{day.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {plural(exerciseCount.get(day.dayId) ?? 0, "exercise")}
                        {day.scheduledOn ? ` · ${WEEKDAY_NAMES[weekdayMon0(day.scheduledOn)].slice(0, 3)} ${formatDMY(day.scheduledOn).slice(0, 5)}` : ""}
                      </p>
                    </div>
                    <Badge variant={day.state === "done" ? "default" : day.state === "missed" ? "outline" : day.state === "due_today" || day.state === "in_progress" ? "secondary" : "outline"}>{STATE_LABEL[day.state]}</Badge>
                  </div>
                  {day.state === "done" && day.sessionId ? (
                    <Link href={`/client/train/session/${day.sessionId}`} className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
                      View workout <ChevronRightIcon className="size-4" aria-hidden />
                    </Link>
                  ) : week.phase === "not_started" ? null : (
                    <StartSessionButton dayId={day.dayId} variant={highlighted ? "default" : "outline"}>
                      {day.state === "in_progress" ? "Resume workout" : "Start workout"}
                    </StartSessionButton>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <StartSessionButton variant="outline">Start an empty workout</StartSessionButton>

      <nav aria-label="Training history" className="grid grid-cols-2 gap-2">
        <Link href="/client/train/calendar" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border bg-card text-body font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <CalendarDaysIcon className="size-5" aria-hidden /> Calendar
        </Link>
        <Link href="/client/train/records" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border bg-card text-body font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <TrophyIcon className="size-5" aria-hidden /> Records
        </Link>
      </nav>

      {recentPrs.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrophyIcon className="size-5 text-primary" aria-hidden /> Recent personal records
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {recentPrs.map((p) => (
                <li key={p.exerciseId} className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-medium">{p.exerciseName}</span>
                  <span className="text-muted-foreground">
                    {describeRecord(p)} · {formatDMY(p.achievedOn)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {recent.length > 0 ? (
        <section aria-labelledby="history-heading" className="grid gap-2">
          <h2 id="history-heading" className="text-lg font-semibold">
            History
          </h2>
          <ul className="grid gap-2">
            {recent.map((s) => (
              <li key={s.id}>
                <Link href={`/client/train/session/${s.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border px-4 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span>
                    <span className="block font-medium">{s.title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {formatDMY(s.performed_on)} · {s.completed_at ? `${plural(s.setCount, "set")}` : "not finished"}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {s.prCount > 0 ? (
                      <Badge aria-label={`${s.prCount} personal ${s.prCount === 1 ? "record" : "records"}`}>
                        <TrophyIcon aria-hidden /> {s.prCount} {s.prCount === 1 ? "PR" : "PRs"}
                      </Badge>
                    ) : null}
                    <ChevronRightIcon className="size-5 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
