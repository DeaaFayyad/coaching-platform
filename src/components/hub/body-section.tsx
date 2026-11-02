import { WeightChart } from "@/components/charts/weight-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";
import { formatDMY } from "@/lib/format/au";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

/**
 * Body weight and food logging, kept in supporting roles: weight is a smoothed trend only (never one day's number), food is
 * shown as days logged and how close, in words that don't scold. The photos and measurements are in the Body section below.
 */
export function BodySection({ d }: { d: HubData }) {
  const trend = d.progress.trend;
  const food = d.foodWeeks.slice(-6);
  const anyFood = food.some((w) => w.daysLogged > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Body and food</CardTitle>
        <CardDescription>
          {trend.current === null ? "Weigh-ins, when you add them, appear as a gentle trend rather than a daily number." : `Trend ${nf.format(trend.current)} kg${trend.change14 !== null ? ` · ${trend.change14 > 0 ? "+" : trend.change14 < 0 ? "−" : "±"}${nf.format(Math.abs(trend.change14))} kg over two weeks` : ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {d.progress.series.length > 1 ? <WeightChart series={d.progress.series.slice(-90)} height={200} /> : null}

        {anyFood ? (
          <section aria-labelledby="food-heading" className="grid gap-2">
            <h3 id="food-heading" className="font-medium">
              Food logging
            </h3>
            <ul className="grid gap-1.5">
              {food.map((w) => (
                <li key={w.weekStart} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="text-muted-foreground">{formatDMY(w.weekStart).slice(0, 5)}</span>
                  <span role="img" aria-label={`${w.daysLogged} of 7 days logged`} className="flex gap-1">
                    {Array.from({ length: 7 }, (_, i) => (
                      <span key={i} className={`h-2.5 flex-1 rounded-full ${i < w.daysLogged ? "bg-primary" : "bg-muted"}`} />
                    ))}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {w.daysLogged} of 7{w.adherencePct !== null ? ` · ${w.adherencePct}% on target` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-sm text-muted-foreground">Log your food for a few days and the weeks fill in here.</p>
        )}
      </CardContent>
    </Card>
  );
}
