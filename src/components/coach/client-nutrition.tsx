import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, UtensilsIcon } from "lucide-react";
import { KcalChart } from "@/components/charts/kcal-chart";
import { MacroSplitBar } from "@/components/nutrition/macro-widgets";
import { PlanCard } from "@/components/nutrition/plan-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlanView, WeekView } from "@/lib/data/nutrition";
import { addDays, formatDMY, WEEKDAY_NAMES, weekdayMon0 } from "@/lib/format/au";
import { dayAdherence } from "@/lib/nutrition/adherence";
import type { TargetRow } from "@/lib/nutrition/day-type";
import { entryChecks } from "@/lib/nutrition/entries";
import { ReviewEntryRow } from "./entry-review";
import { AssignClientPlanDialog } from "./nutrition-dialogs-client";
import { TargetsForm } from "./targets-form";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

/** The coach's nutrition view of one client: targets, a week of adherence, entries to review, and the meal plan. */
export function ClientNutrition({
  clientId,
  clientName,
  today,
  week,
  targetRows,
  plan,
  templates,
}: {
  clientId: string;
  clientName: string;
  today: string;
  week: WeekView;
  targetRows: TargetRow[];
  plan: PlanView | null;
  templates: { id: string; name: string }[];
}) {
  const { summary, days } = week;
  const href = (weekStart: string) => `/coach/clients/${clientId}?tab=nutrition&week=${weekStart}`;
  const latest = (t: "training" | "rest") => targetRows.filter((r) => r.dayType === t).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;

  const chart = days.map((d) => ({ label: WEEKDAY_NAMES[weekdayMon0(d.date)].slice(0, 3), kcal: d.entries.length ? Math.round(d.totals.total.kcal) : null, target: d.targets ? Math.round(d.targets.kcal) : null }));
  const flaggedDays = new Set(days.filter((d) => d.entries.some((e) => entryChecks(e).needsReview)).map((d) => d.date));
  const planDay = plan ? (plan.days.find((d) => d.day_type === days.find((x) => x.date === today)?.dayType) ?? plan.days[0]) : undefined;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Targets</CardTitle>
          <CardDescription>Separate calories and macros for training and rest days. Clients see these on their Food tab.</CardDescription>
        </CardHeader>
        <CardContent>
          <TargetsForm clientId={clientId} today={today} training={latest("training")} rest={latest("rest")} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>This week</CardTitle>
            <CardDescription>
              {formatDMY(week.weekStart)} to {formatDMY(addDays(week.weekStart, 6))}
            </CardDescription>
          </div>
          <nav aria-label="Week" className="flex items-center gap-1">
            <Link href={href(addDays(week.weekStart, -7))} aria-label="Previous week" className="flex size-9 items-center justify-center rounded-lg border outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <ChevronLeftIcon className="size-4" aria-hidden />
            </Link>
            <Link href={href(addDays(week.weekStart, 7))} aria-label="Next week" className="flex size-9 items-center justify-center rounded-lg border outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <ChevronRightIcon className="size-4" aria-hidden />
            </Link>
          </nav>
        </CardHeader>
        <CardContent className="grid gap-5">
          {summary.daysLogged === 0 ? (
            <EmptyState icon={UtensilsIcon} title="Nothing logged this week" description={`${clientName} hasn't logged food for this week yet.`} className="p-6" />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Days logged" value={`${summary.daysLogged} of ${summary.daysInPeriod}`} />
                <Stat label="Average calories" value={`${nf.format(summary.average?.kcal ?? 0)}`} sub={summary.averageTargets ? `target ${nf.format(summary.averageTargets.kcal)}` : "no target set"} />
                <Stat label="Average protein" value={`${nf.format(summary.average?.proteinG ?? 0)} g`} sub={summary.averageTargets ? `target ${nf.format(summary.averageTargets.proteinG)} g` : undefined} />
                <Stat label="Adherence" value={summary.adherencePct === null ? "–" : `${summary.adherencePct}%`} sub="logged days vs targets" />
              </dl>
              <KcalChart data={chart} />
              <div className="grid gap-2">
                <h3 className="text-sm font-medium">Where the calories came from</h3>
                <MacroSplitBar split={summary.split} />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Food log</CardTitle>
          <CardDescription>Days with something worth a look are open. Flag an entry or correct it; your client&apos;s original numbers are always kept.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {days.map((d) => {
            const adherence = d.targets && d.entries.length ? dayAdherence(d.totals.total, d.targets).score : null;
            return (
              <details key={d.date} open={flaggedDays.has(d.date)} className="rounded-xl border">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <span className="font-medium">
                    {WEEKDAY_NAMES[weekdayMon0(d.date)]} {formatDMY(d.date).slice(0, 5)}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{d.dayType === "training" ? "training day" : "rest day"}</span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                    {d.entries.length === 0 ? "Not logged" : `${nf.format(d.totals.total.kcal)} kcal${d.targets ? ` of ${nf.format(d.targets.kcal)}` : ""}`}
                    {adherence !== null ? <Badge variant="outline">{adherence}%</Badge> : null}
                    {flaggedDays.has(d.date) ? <Badge variant="secondary">Review</Badge> : null}
                  </span>
                </summary>
                <div className="grid gap-2 px-3 pb-3">
                  {d.entries.length === 0 ? <p className="text-sm text-muted-foreground">Nothing logged.</p> : <ul className="grid gap-2">{d.entries.map((e) => <ReviewEntryRow key={e.id} entry={e} />)}</ul>}
                  {d.waterMl > 0 ? <p className="text-xs text-muted-foreground">Water: {nf.format(d.waterMl)} mL</p> : null}
                </div>
              </details>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Meal plan</h2>
          <div className="flex gap-2">
            {plan ? (
              <Link href={`/coach/nutrition/plans/${plan.plan.id}`} className="inline-flex h-7 items-center rounded-lg border px-2.5 text-[0.8rem] font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                Edit plan
              </Link>
            ) : null}
            <AssignClientPlanDialog clientId={clientId} clientName={clientName} templates={templates} hasActive={plan !== null} />
          </div>
        </div>
        {plan && planDay ? <PlanCard planId={plan.plan.id} planName={plan.plan.name} day={planDay} date={today} readOnly /> : <p className="text-sm text-muted-foreground">No meal plan assigned. Targets work fine on their own; add a plan if {clientName} wants specific meals.</p>}
      </div>
    </div>
  );
}
