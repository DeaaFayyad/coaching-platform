import { ScaleIcon } from "lucide-react";
import Link from "next/link";
import { WeightChart } from "@/components/charts/weight-chart";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProgressData } from "@/lib/data/progress";
import { formatDMY } from "@/lib/format/au";
import { nudgeHref } from "@/lib/messaging/nudges";
import { METRIC_META } from "@/lib/progress/measurements";
import { PhotoGallery } from "./photo-gallery";

const signed = (v: number) => `${v > 0 ? "+" : ""}${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(v)}`;

export type ProgressViewer = { role: "client" } | { role: "coach"; clientId: string; clientName: string };

/** Weight chart, measurement changes and photos. Used by the client's Progress tab and the coach's client page. */
export function ProgressView({ data, canDeletePhotos, viewer = { role: "client" }, hideWeight = false }: { data: ProgressData; canDeletePhotos: boolean; viewer?: ProgressViewer; /** The weight chart is already shown elsewhere on the page (the hub). */ hideWeight?: boolean }) {
  const { series, trend, summaries, photos } = data;
  const logged = summaries.filter((s) => s.latest !== null && s.key !== "weight_kg");

  return (
    <div className="grid gap-5">
      {hideWeight ? null : (
      <Card>
        <CardHeader>
          <CardTitle>Weight</CardTitle>
          <CardDescription>
            {trend.current === null
              ? "No weigh-ins yet."
              : `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(trend.current)} kg${trend.change7 !== null ? ` · ${signed(trend.change7)} kg over the last week` : ""}${trend.change14 !== null ? ` · ${signed(trend.change14)} kg over two weeks` : ""}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {series.length > 0 ? (
            <WeightChart series={series} />
          ) : viewer.role === "coach" ? (
            <EmptyState
              icon={ScaleIcon}
              title={`${viewer.clientName.split(/\s+/)[0]} hasn't logged a weigh-in yet`}
              description="Their weight chart appears here once they do."
              action={
                <Button asChild variant="outline">
                  <Link href={nudgeHref(viewer.clientId, "weigh_in")}>Nudge them to weigh in</Link>
                </Button>
              }
              className="p-6"
            />
          ) : (
            <EmptyState icon={ScaleIcon} title="Log your first weigh-in" description="Weigh in the same way each time (first thing in the morning is best) and the chart fills in." className="p-6" />
          )}
        </CardContent>
      </Card>
      )}

      {logged.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Measurements</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Measure</TableHead>
                    <TableHead className="text-right">First</TableHead>
                    <TableHead className="text-right">Latest</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logged.map((s) => (
                    <TableRow key={s.key}>
                      <TableCell className="font-medium">{METRIC_META[s.key].label}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.first?.value} {METRIC_META[s.key].unit}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.latest?.value} {METRIC_META[s.key].unit}
                        <span className="block text-xs text-muted-foreground">{s.latest ? formatDMY(s.latest.date) : ""}</span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{s.change === null ? "–" : `${signed(s.change)} ${METRIC_META[s.key].unit}`}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Photos</CardTitle>
          <CardDescription>Private: only visible to the client and their coach.</CardDescription>
        </CardHeader>
        <CardContent>
          <PhotoGallery photos={photos} canDelete={canDeletePhotos} />
        </CardContent>
      </Card>
    </div>
  );
}
