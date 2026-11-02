import { TrophyIcon } from "lucide-react";
import { LiftChart } from "@/components/hub/lift-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";
import { formatDMY } from "@/lib/format/au";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

export function StrengthSection({ d }: { d: HubData }) {
  if (d.lifts.length === 0 && d.prs.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Strength</CardTitle>
          <CardDescription>Your lifts appear here after a couple of sessions with weights logged.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Strength</CardTitle>
        <CardDescription>The best estimated 1 rep max from each session, for the lifts you do most.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {d.lifts.map((l) => (
          <section key={l.exerciseId} aria-label={l.name} className="grid gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="font-medium">{l.name}</h3>
              {l.change ? (
                <p className="text-sm text-muted-foreground">
                  {nf.format(l.change.then)} → <span className="font-semibold text-foreground">{nf.format(l.change.now)} kg</span>
                  {l.change.delta !== 0 ? ` (${l.change.delta > 0 ? "+" : "−"}${nf.format(Math.abs(l.change.delta))})` : ""}
                </p>
              ) : null}
            </div>
            <LiftChart name={l.name} points={l.points} />
          </section>
        ))}

        {d.prs.length > 0 ? (
          <section aria-labelledby="pr-heading" className="grid gap-2">
            <h3 id="pr-heading" className="flex items-center gap-1.5 font-medium">
              <TrophyIcon className="size-4 text-primary" aria-hidden /> Personal records
            </h3>
            <ul className="divide-y rounded-xl border">
              {d.prs.map((p) => (
                <li key={`${p.exerciseId}-${p.achievedOn}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
                  <span className="font-medium">
                    {p.exerciseName} {p.isNew ? <Badge className="ml-1">New PR</Badge> : null}
                  </span>
                  <span className="text-muted-foreground">
                    {p.summary} · {formatDMY(p.achievedOn)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
