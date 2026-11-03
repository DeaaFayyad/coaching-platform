import type { LucideIcon } from "lucide-react";
import { Illustration, type IllustrationName } from "@/components/ds/illustrations";
import { cn } from "@/lib/utils";

/**
 * Consistent "nothing here yet" panel. Every list and data screen uses this instead of a blank space. Give it a small
 * `illustration` for a friendly screen, or an `icon` for a compact one; say what is missing, and what to do about it.
 */
export function EmptyState({
  icon: Icon,
  illustration,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  illustration?: IllustrationName;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-8 text-center", className)}>
      {illustration ? (
        <Illustration name={illustration} />
      ) : Icon ? (
        <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </div>
      ) : null}
      <div className="grid gap-1">
        <p className="font-medium">{title}</p>
        {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
