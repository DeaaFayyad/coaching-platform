import { EmptyState } from "@/components/shared/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface LegendItem {
  label: string;
  /** A Tailwind background class (`bg-primary`, `bg-chart-3`) or a CSS colour. */
  swatch: string;
}

/**
 * The same frame around every chart: a title, the headline number, the chart itself, a legend, and a sentence for screen
 * readers saying what the chart shows (a chart is a picture; the sentence, and the numbers beside it, are the content).
 * Loading and empty are part of the frame, so every chart handles them the same way and the page does not jump.
 */
export function ChartFrame({
  title,
  subtitle,
  value,
  unit,
  summary,
  legend,
  loading = false,
  empty,
  height = 160,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  value?: React.ReactNode;
  unit?: string;
  /** What the chart shows, in a sentence. Required: it is what a screen reader reads. */
  summary: string;
  legend?: LegendItem[];
  loading?: boolean;
  /** Shown instead of the chart when there is nothing to draw yet. */
  empty?: { title: string; description?: string };
  height?: number;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn("grid gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 shadow-card", className)} aria-label={`${title}. ${summary}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="text-headline">{title}</p>
          {subtitle ? <p className="text-caption text-muted-foreground">{subtitle}</p> : null}
        </div>
        {value !== undefined ? (
          <p className="text-title text-right">
            {value}
            {unit ? <span className="ml-1 text-caption font-normal text-muted-foreground">{unit}</span> : null}
          </p>
        ) : null}
      </div>
      {loading ? (
        <div role="status" aria-live="polite" aria-busy="true" style={{ height }}>
          <span className="sr-only">Loading</span>
          <Skeleton className="size-full rounded-xl" />
        </div>
      ) : empty ? (
        <EmptyState illustration="chart" title={empty.title} description={empty.description} className="border-0 p-2" />
      ) : (
        <div style={{ minHeight: height }}>{children}</div>
      )}
      {legend && legend.length > 0 && !loading && !empty ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2.5 rounded-sm", l.swatch.startsWith("bg-") ? l.swatch : "")} style={l.swatch.startsWith("bg-") ? undefined : { background: l.swatch }} />
              {l.label}
            </li>
          ))}
        </ul>
      ) : null}
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
