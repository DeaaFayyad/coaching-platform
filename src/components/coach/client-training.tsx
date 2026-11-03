import { plural } from "@/lib/format/plural";
import Link from "next/link";
import { ChevronRightIcon, DumbbellIcon, TrophyIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ClientTraining } from "@/lib/data/training";
import { formatDMY } from "@/lib/format/au";
import { describeRecord } from "@/lib/training/pr";
import { cn } from "@/lib/utils";
import { ClientTrainingCalendar } from "./client-training-calendar";
import { AssignToClientDialog } from "./program-dialogs";

/** The coach's view of one client's training: current week, recent sessions and PRs. */
export function ClientTrainingCard({
  clientId,
  clientName,
  training,
  templates,
  today,
}: {
  clientId: string;
  clientName: string;
  training: ClientTraining;
  templates: { id: string; name: string }[];
  today: string;
}) {
  const { program, week, recent, recentPrs } = training;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>Training</CardTitle>
          <CardDescription>
            {program && week
              ? `${program.name} · ${week.phase === "not_started" ? `starts ${formatDMY(program.startDate)}` : week.phase === "finished" ? "finished" : `week ${week.weekIndex + 1} of ${week.totalWeeks}`}`
              : "No active program"}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {program ? (
            <Link href={`/coach/programs/${program.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Edit program
            </Link>
          ) : null}
          <AssignToClientDialog clientId={clientId} clientName={clientName} templates={templates} defaultStart={today} hasActive={program !== null} />
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        {training.tree && program ? (
          <div className="grid gap-2">
            {week && week.days.length > 0 ? <h3 className="text-sm font-medium">This week: {week.doneCount} of {week.days.length} done</h3> : null}
            <ClientTrainingCalendar
              key={program.id}
              programId={program.id}
              initial={training.tree}
              exerciseInfo={training.exerciseInfo}
              currentWeek={week?.phase === "active" ? week.weekIndex : undefined}
              dayStates={Object.fromEntries((week?.days ?? []).map((d) => [d.dayId, d.state]))}
            />
            {week && week.days.some((d) => d.state === "done" && d.sessionId) ? (
              <p className="text-caption text-muted-foreground">
                Finished this week:{" "}
                {week.days
                  .filter((d) => d.state === "done" && d.sessionId)
                  .map((d, i) => (
                    <span key={d.dayId}>
                      {i > 0 ? ", " : ""}
                      <Link href={`/coach/clients/${clientId}/sessions/${d.sessionId}`} className="underline underline-offset-4">
                        {d.name}
                      </Link>
                    </span>
                  ))}
              </p>
            ) : null}
          </div>
        ) : null}

        {recentPrs.length > 0 ? (
          <div className="grid gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-medium">
              <TrophyIcon className="size-4 text-primary" aria-hidden /> Recent personal records
            </h3>
            <ul className="grid gap-1.5 text-sm">
              {recentPrs.map((p) => (
                <li key={p.exerciseId} className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-medium">{p.exerciseName}</span>
                  <span className="text-muted-foreground">
                    {describeRecord(p)} · {formatDMY(p.achievedOn)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Recent workouts</h3>
          {recent.length === 0 ? (
            <EmptyState icon={DumbbellIcon} title="No workouts logged yet" description="Sessions your client logs will show up here, with their numbers and any PRs." className="p-6" />
          ) : (
            <ul className="grid gap-1.5">
              {recent.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/coach/clients/${clientId}/sessions/${s.id}`}
                    className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}
                  >
                    <span>
                      <span className="font-medium">{s.title}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {formatDMY(s.performed_on)} · {s.completed_at ? `${plural(s.setCount, "set")}` : "not finished"}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {s.prCount > 0 ? (
                        <Badge aria-label={`${s.prCount} personal ${s.prCount === 1 ? "record" : "records"}`}>
                          <TrophyIcon aria-hidden /> {s.prCount} {s.prCount === 1 ? "PR" : "PRs"}
                        </Badge>
                      ) : null}
                      <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
