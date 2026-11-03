import { TrophyIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RecordsPageData } from "@/lib/data/history";
import { formatDMY } from "@/lib/format/au";
import { formatDistance, formatDuration } from "@/lib/training/exercise-types";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Line({ label, value, on }: { label: string; value: string; on: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-body tabular-nums">
        <span className="font-medium">{value}</span> <span className="text-caption text-muted-foreground">{formatDMY(on)}</span>
      </dd>
    </div>
  );
}

/**
 * Every exercise the person has done, with the best they have managed: heaviest, estimated 1RM, best set, best session, longest,
 * furthest, and the heaviest weight for each rep count from 1 to 12. Worked out from the sets themselves, so it is always complete.
 */
export function RecordsView({ data }: { data: RecordsPageData }) {
  if (data.records.length === 0) {
    return <p className="rounded-2xl border bg-card p-5 text-body text-muted-foreground">Your records will show up here after your first logged workout. Every set counts.</p>;
  }
  return (
    <ul className="grid gap-3">
      {data.records.map((r) => (
        <li key={r.exerciseId} className="rounded-2xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-headline">{r.name}</h2>
            <Badge variant="outline">{pretty(r.muscleGroup)}</Badge>
          </div>
          <p className="text-caption text-muted-foreground">
            {r.sessions} {r.sessions === 1 ? "workout" : "workouts"}
          </p>
          <dl className="mt-2 grid gap-1.5">
            {r.heaviest ? <Line label={r.type === "weighted_bodyweight" ? "Heaviest added load" : "Heaviest"} value={`${nf.format(r.heaviest.value)} kg × ${r.heaviest.reps}`} on={r.heaviest.on} /> : null}
            {r.best1rm ? <Line label="Estimated 1RM" value={`${nf.format(r.best1rm.value)} kg`} on={r.best1rm.on} /> : null}
            {r.bestReps ? <Line label="Most reps in a set" value={String(r.bestReps.value)} on={r.bestReps.on} /> : null}
            {r.leastAssist ? <Line label="Least assistance" value={r.leastAssist.value === 0 ? `Unassisted × ${r.leastAssist.reps}` : `${nf.format(r.leastAssist.value)} kg × ${r.leastAssist.reps}`} on={r.leastAssist.on} /> : null}
            {r.bestSetVolume ? <Line label="Best set (volume)" value={`${nf.format(r.bestSetVolume.value)} kg: ${nf.format(r.bestSetVolume.kg)} kg × ${r.bestSetVolume.reps}`} on={r.bestSetVolume.on} /> : null}
            {r.bestSessionVolume ? <Line label="Best workout (volume)" value={`${nf.format(r.bestSessionVolume.value)} kg`} on={r.bestSessionVolume.on} /> : null}
            {r.longestSeconds ? <Line label="Longest time" value={formatDuration(r.longestSeconds.value)} on={r.longestSeconds.on} /> : null}
            {r.furthestMetres ? <Line label="Furthest" value={formatDistance(r.furthestMetres.value)} on={r.furthestMetres.on} /> : null}
          </dl>
          {r.byReps.length > 0 ? (
            <details className="mt-3 rounded-xl bg-muted/60 p-3">
              <summary className="flex min-h-9 cursor-pointer items-center gap-2 text-body font-medium">
                <TrophyIcon className="size-4 text-primary" aria-hidden /> Best weight for each rep count
              </summary>
              <table className="mt-2 w-full text-body tabular-nums">
                <thead>
                  <tr className="text-left text-caption text-muted-foreground">
                    <th scope="col" className="py-1 font-normal">
                      Reps
                    </th>
                    <th scope="col" className="py-1 font-normal">
                      Weight
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      When
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.byReps.map((x) => (
                    <tr key={x.reps} className="border-t border-border/60">
                      <th scope="row" className="py-1.5 text-left font-normal">
                        {x.reps}
                      </th>
                      <td className="py-1.5">{nf.format(x.kg)} kg</td>
                      <td className="py-1.5 text-right text-caption text-muted-foreground">{formatDMY(x.on)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
