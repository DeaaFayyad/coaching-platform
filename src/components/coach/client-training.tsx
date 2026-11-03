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
import { AssignToClientDialog } from "./program-dialogs";

const STATE: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  done: { label: "Done", variant: "default" },
  due_today: { label: "Due today", variant: "secondary" },
  in_progress: { label: "In progress", variant: "secondary" },
  missed: { label: "Missed", variant: "destructive" },
  upcoming: { label: "Upcoming", variant: "outline" },
};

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
        {week && week.days.length > 0 ? (
          <div className="grid gap-2">
            <h3 className="text-sm font-medium">This week: {week.doneCount} of {week.days.length} done</h3>
            <ul className="grid gap-1.5">
              {week.days.map((d) => (
                <li key={d.dayId} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {d.name}
                    {d.scheduledOn ? <span className="text-muted-foreground"> · {formatDMY(d.scheduledOn).slice(0, 5)}</span> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    {d.state === "done" && d.sessionId ? (
                      <Link href={`/coach/clients/${clientId}/sessions/${d.sessionId}`} className="text-xs underline-offset-4 hover:underline">
                        View
                      </Link>
                    ) : null}
                    <Badge variant={STATE[d.state].variant}>{STATE[d.state].label}</Badge>
                  </span>
                </li>
              ))}
            </ul>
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
