import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Loading placeholders in the shape of what is coming, so the page does not jump when it arrives. They shimmer (and do not
 * move at all with "reduce motion"). Each is announced once, politely, as "Loading".
 */
function Loading({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">Loading</span>
      {children}
    </div>
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <Loading className={cn("grid gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3.5", i === lines - 1 && lines > 1 ? "w-2/3" : "w-full")} />
      ))}
    </Loading>
  );
}

export function SkeletonStat({ className }: { className?: string }) {
  return (
    <Loading className={cn("grid gap-2 rounded-2xl bg-card p-4 ring-1 ring-foreground/10", className)}>
      <Skeleton className="h-3.5 w-20" />
      <Skeleton className="h-9 w-24" />
      <Skeleton className="h-3 w-28" />
    </Loading>
  );
}

export function SkeletonCard({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <Loading className={cn("grid gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10", className)}>
      <Skeleton className="h-5 w-1/3" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3.5", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </Loading>
  );
}

export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <Loading className={cn("grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 p-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </div>
      ))}
    </Loading>
  );
}
