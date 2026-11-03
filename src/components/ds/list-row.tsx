import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * One row in a list: something on the left (an avatar or icon), a title and a line under it, something on the right (a badge,
 * a value, a time), and a chevron when it goes somewhere. Rows are at least 56px tall, so they are easy to hit with a thumb.
 * Give it `href` to make the whole row a link, or `onClick` to make it a button; with neither it is plain content.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  href,
  onClick,
  selected,
  className,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  href?: string;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
}) {
  const interactive = Boolean(href || onClick);
  const content = (
    <>
      {leading ? <span className="flex shrink-0 items-center">{leading}</span> : null}
      <span className="grid min-w-0 flex-1 gap-0.5 text-left">
        <span className="truncate text-body font-medium">{title}</span>
        {subtitle ? <span className="truncate text-caption text-muted-foreground">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-2 text-caption text-muted-foreground">{trailing}</span> : null}
      {interactive ? <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
    </>
  );
  const base = cn("flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left outline-none", interactive && "transition-colors duration-150 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 motion-reduce:transition-none", selected && "bg-brand-soft", className);
  if (href) {
    return (
      <Link href={href} className={base} aria-current={selected ? "true" : undefined}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={base} aria-pressed={selected}>
        {content}
      </button>
    );
  }
  return <div className={base}>{content}</div>;
}

/** The container for a stack of rows: one rounded card, hairlines between rows. */
export function ListGroup({ children, className, label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <ul aria-label={label} className={cn("divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 shadow-card", className)}>
      {Array.isArray(children) ? children.map((c, i) => <li key={i}>{c}</li>) : <li>{children}</li>}
    </ul>
  );
}
