import { MinusIcon, TrendingDownIcon, TrendingUpIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Sparkline } from "@/components/charts/sparkline";
import { cn } from "@/lib/utils";

export interface StatDelta {
  /** "+1.4 kg", "3 more than last week". */
  text: string;
  direction: "up" | "down" | "flat";
  /** Whether this direction is good news. Neutral (the default) uses no colour: a falling number is not an alarm. */
  good?: boolean | null;
}

/**
 * One headline number with a label, an optional change and an optional trend line. It is a plain group of text (not a
 * definition list), so it can sit in any grid. Change is shown with an arrow AND words, never colour alone, and a change
 * that is not good news is never red.
 */
export function StatTile({
  label,
  value,
  unit,
  delta,
  hint,
  icon: Icon,
  spark,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  delta?: StatDelta;
  hint?: string;
  icon?: LucideIcon;
  spark?: number[];
  href?: string;
  className?: string;
}) {
  const DeltaIcon = delta?.direction === "up" ? TrendingUpIcon : delta?.direction === "down" ? TrendingDownIcon : MinusIcon;
  const body = (
    <div className={cn("grid h-full gap-1.5 rounded-2xl bg-card p-4 ring-1 ring-foreground/10 shadow-card", href && "transition-[box-shadow,transform] duration-150 ease-out-soft hover:shadow-raised active:scale-[0.99] motion-reduce:transition-none", className)}>
      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
        {Icon ? <Icon className="size-4" aria-hidden /> : null}
        {label}
      </p>
      <div className="flex items-end justify-between gap-2">
        <p className="text-stat text-foreground">
          {value}
          {unit ? <span className="ml-1 text-caption font-normal text-muted-foreground">{unit}</span> : null}
        </p>
        {spark && spark.length > 1 ? <Sparkline values={spark} className="shrink-0 text-primary" /> : null}
      </div>
      {delta ? (
        <p className={cn("flex items-center gap-1 text-caption", delta.good ? "text-success" : "text-muted-foreground")}>
          <DeltaIcon className="size-3.5" aria-hidden />
          <span className="sr-only">{delta.direction === "up" ? "Up: " : delta.direction === "down" ? "Down: " : "No change: "}</span>
          {delta.text}
        </p>
      ) : null}
      {hint ? <p className="text-caption text-muted-foreground">{hint}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {body}
    </Link>
  ) : (
    body
  );
}
