import { ArrowRightIcon, CameraIcon } from "lucide-react";
import Link from "next/link";
import { PhotoSlider } from "@/components/hub/photo-slider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";
import { formatDMY } from "@/lib/format/au";
import type { RangeKey } from "@/lib/stats/snapshot";
import { cn } from "@/lib/utils";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "since_start", label: "Since I started" },
  { key: "12w", label: "12 weeks" },
  { key: "4w", label: "4 weeks" },
];

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
/** A signed change in neutral words and colour: a number going down is not bad news, so nothing here is red or green. */
const change = (v: number, unit: string) => (v === 0 ? "no change" : `${v > 0 ? "+" : "−"}${nf.format(Math.abs(v))}${unit ? ` ${unit}` : ""}`);

function Row({ label, then, now, unit, delta }: { label: string; then: number; now: number; unit: string; delta: number }) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 py-2">
      <span className="text-sm font-medium">{label}</span>
      <span className="text-right text-xs text-muted-foreground">{change(delta, unit)}</span>
      <span className="col-span-2 flex items-center gap-2 text-lg tabular-nums">
        <span className="text-muted-foreground">
          {nf.format(then)}
          <span className="sr-only"> then</span>
        </span>
        <ArrowRightIcon className="size-4 text-muted-foreground" aria-hidden />
        <span className="font-semibold">
          {nf.format(now)}
          <span className="sr-only"> now</span>
        </span>
        <span className="text-xs font-normal text-muted-foreground">{unit}</span>
      </span>
    </li>
  );
}

/** Day one beside today: the one comparison that is always fair, because it is only ever with yourself. */
export function ThenNowCard({ d, basePath }: { d: HubData; basePath: string }) {
  const t = d.thenNow;
  const join = basePath.includes("?") ? "&" : "?";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Then and now</CardTitle>
        <CardDescription>
          {formatDMY(t.from)} to today. Only ever you against your own start.
        </CardDescription>
        <nav aria-label="Time range" className="-mx-1 flex flex-wrap gap-1.5 pt-1">
          {RANGES.map((r) => (
            <Link
              key={r.key}
              href={`${basePath}${join}range=${r.key}`}
              aria-current={d.range === r.key ? "true" : undefined}
              className={cn("inline-flex h-9 items-center rounded-lg border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", d.range === r.key ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted")}
            >
              {r.label}
            </Link>
          ))}
        </nav>
      </CardHeader>
      <CardContent className="grid gap-4">
        {d.photoPair ? <PhotoSlider pose={d.photoPair.pose} then={d.photoPair.then} now={d.photoPair.now} /> : null}

        {t.hasAnything ? (
          <ul className="divide-y">
            {t.lift ? <Row label={`${t.lift.name}, estimated 1 rep max`} then={t.lift.then} now={t.lift.now} unit="kg" delta={t.lift.delta} /> : null}
            {t.rows.map((r) => <Row key={r.key} label={r.label} then={r.then} now={r.now} unit={r.unit} delta={r.delta} />)}
            {t.weight ? <Row label="Body weight (7-day average)" then={t.weight.then} now={t.weight.now} unit="kg" delta={t.weight.delta} /> : null}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">There isn&apos;t enough yet to compare. A couple of weeks of training and a photo or two, and this fills in.</p>
        )}

        {!d.photoPair && d.viewer === "client" ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <CameraIcon className="size-4" aria-hidden /> Add a progress photo on two different days to see them side by side. Photos stay private to you and your coach.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
