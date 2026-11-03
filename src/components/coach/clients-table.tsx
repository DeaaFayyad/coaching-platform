import Link from "next/link";
import { Sparkline } from "@/components/charts/sparkline";
import { GOAL_LABEL, InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { RiskBadge } from "@/components/coach/risk-badge";
import { PersonAvatar } from "@/components/ds/person-avatar";
import { ProgressRing } from "@/components/ds/progress-ring";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ClientListItem } from "@/lib/data/clients";
import { formatDMY } from "@/lib/format/au";
import { lastActiveLabel, type TableRow as Stats } from "@/lib/stats/client-table";

const kg = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

/**
 * The coach's clients at a glance: weight trend, how this week's training is going, when they last opened the app, and the risk
 * level. The trend is a shape and a number with no colour judgement (a client who is cutting and one who is bulking both have
 * a "good" direction, and only the coach knows which).
 */
export function ClientsTable({ clients, stats }: { clients: ClientListItem[]; stats: Map<string, Stats> }) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Client</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden sm:table-cell">Weight</TableHead>
            <TableHead>This week</TableHead>
            <TableHead className="hidden md:table-cell">Last active</TableHead>
            <TableHead className="hidden sm:table-cell">Risk</TableHead>
            <TableHead className="hidden xl:table-cell">Goal</TableHead>
            <TableHead className="hidden xl:table-cell">Started</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {clients.map((c) => {
            const s = stats.get(c.id);
            return (
              <TableRow key={c.id}>
                <TableCell>
                  <Link href={`/coach/clients/${c.id}`} className="flex min-w-0 items-center gap-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <PersonAvatar name={c.full_name} />
                    <span className="grid min-w-0">
                      <span className="truncate font-medium underline-offset-4 hover:underline">{c.full_name}</span>
                      <span className="truncate text-xs text-muted-foreground">{c.email}</span>
                    </span>
                  </Link>
                  {c.tags.length > 0 ? (
                    <span className="mt-1 flex flex-wrap gap-1 pl-12">
                      {c.tags.slice(0, 3).map((t) => (
                        <Badge key={t} variant="outline">
                          {t}
                        </Badge>
                      ))}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    <StatusBadge status={c.status} />
                    <InviteBadge state={c.invite} />
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {s && s.spark.length >= 2 ? (
                    <span className="flex items-center gap-2">
                      <Sparkline values={s.spark} width={88} height={28} className="text-primary" />
                      <span className="text-sm tabular-nums">
                        {kg.format(s.deltaKg ?? 0)} kg<span className="sr-only"> across recent weigh-ins</span>
                      </span>
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">{s && s.spark.length === 1 ? "One weigh-in" : "No weigh-ins"}</span>
                  )}
                </TableCell>
                <TableCell>
                  {s && s.planned !== null ? (
                    <span className="flex items-center gap-2">
                      <ProgressRing value={s.done} max={s.planned} size={32} stroke={5} label={`${s.done} of ${s.planned} planned workouts done this week`} />
                      <span className="text-sm tabular-nums" aria-hidden>
                        {s.done}/{s.planned}
                      </span>
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">{s && s.done > 0 ? `${s.done} done` : "No plan"}</span>
                  )}
                </TableCell>
                <TableCell className="hidden text-sm md:table-cell">{c.joined ? lastActiveLabel(s?.lastActiveDays ?? null) : "Hasn't joined"}</TableCell>
                <TableCell className="hidden sm:table-cell">{s?.risk ? <RiskBadge level={s.risk.level} score={s.risk.score} /> : <span className="text-sm text-muted-foreground">Not scored</span>}</TableCell>
                <TableCell className="hidden xl:table-cell">
                  <div className="text-sm">{GOAL_LABEL[c.goal_type]}</div>
                  {c.goal_text ? <div className="max-w-56 truncate text-xs text-muted-foreground">{c.goal_text}</div> : null}
                </TableCell>
                <TableCell className="hidden tabular-nums xl:table-cell">{formatDMY(c.start_date)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
