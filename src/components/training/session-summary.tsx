import { TrophyIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SessionDetail } from "@/lib/data/training";
import { formatDMY } from "@/lib/format/au";
import { describePr } from "@/lib/training/pr";

const kg = (v: number) => new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(v);

/** A finished workout, read-only. Shared by the client's history and the coach's view of a client. */
export function SessionSummary({ detail }: { detail: SessionDetail }) {
  const { session, exercises, prs } = detail;
  const realPrs = prs.filter((p) => !p.isBaseline);
  const workingSets = exercises.reduce((n, e) => n + e.sets.filter((s) => !s.isWarmup).length, 0);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{session.title}</h1>
        <p className="text-sm text-muted-foreground">
          {formatDMY(session.performed_on)} · {workingSets} working {workingSets === 1 ? "set" : "sets"}
          {session.completed_at ? "" : " · not finished"}
        </p>
      </div>

      {realPrs.length > 0 ? (
        <Card className="border-primary/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrophyIcon className="size-5 text-primary" aria-hidden /> Personal records
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1.5 text-sm">
              {realPrs.map((p) => (
                <li key={`${p.exerciseId}-${p.type}`}>
                  <span className="font-medium">{p.name}</span>: {describePr(p.type, p.value)}
                  {p.previousValue !== null ? <span className="text-muted-foreground"> (was {kg(p.previousValue)}{p.type === "max_reps" ? "" : " kg"})</span> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {exercises.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sets were logged.</p>
      ) : (
        <ul className="grid gap-3">
          {exercises.map((e) => (
            <li key={e.exerciseId} className="rounded-xl border p-3">
              <p className="font-medium">{e.name}</p>
              <ol className="mt-2 grid gap-1 text-sm">
                {e.sets.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 tabular-nums">
                    <span className="w-6 text-muted-foreground">{s.isWarmup ? "W" : s.setNumber}</span>
                    <span>
                      {s.weightKg ? `${kg(s.weightKg)} kg × ` : ""}
                      {s.reps ?? "–"}
                      {s.weightKg ? "" : " reps"}
                    </span>
                    {s.rpe ? <Badge variant="outline">RPE {s.rpe}</Badge> : null}
                    {s.isWarmup ? <Badge variant="secondary">Warm-up</Badge> : null}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      )}

      {session.notes ? (
        <div className="rounded-xl bg-muted p-3 text-sm">
          <p className="mb-1 font-medium">Notes</p>
          <p className="whitespace-pre-wrap">{session.notes}</p>
        </div>
      ) : null}
    </div>
  );
}
