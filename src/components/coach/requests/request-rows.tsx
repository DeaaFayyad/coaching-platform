import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { CoachRequestItem } from "@/lib/data/requests";
import { formatDMY } from "@/lib/format/au";
import { COACH_STATUS, REASON_LABEL, TYPE_SPECS, isRequestType, type RequestStatus } from "@/lib/requests/spec";

const VARIANT: Record<RequestStatus, "default" | "secondary" | "outline" | "soft"> = { submitted: "default", open: "outline", reviewed: "soft", needs_redo: "secondary", closed: "outline" };

export function StatusBadge({ status }: { status: RequestStatus }) {
  return <Badge variant={VARIANT[status]}>{COACH_STATUS[status].label}</Badge>;
}

/** A list of requests, each a link to its review screen. The coach's words: "Due", "Needs redo". */
export function RequestRows({ items, showClient = true, empty }: { items: CoachRequestItem[]; showClient?: boolean; empty?: string }) {
  if (items.length === 0) return empty ? <p className="text-body text-muted-foreground">{empty}</p> : null;
  return (
    <ul className="grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10">
      {items.map((r) => (
        <li key={r.id}>
          <Link href={`/coach/requests/${r.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-body font-medium">{r.title}</span>
              <span className="truncate text-caption text-muted-foreground">
                {showClient ? `${r.clientName} · ` : ""}
                {isRequestType(r.type) ? TYPE_SPECS[r.type].label : "Request"}
                {r.exerciseLabel ? ` · ${r.exerciseLabel}` : ""}
                {r.dueKind === "by_date" && r.dueOn ? ` · due ${formatDMY(r.dueOn)}` : ""}
                {r.submittedAt ? ` · answered ${formatDMY(r.submittedAt.slice(0, 10))}` : ` · sent ${formatDMY(r.createdAt.slice(0, 10))}`}
              </span>
              {r.cantCount > 0 && r.lastReason ? <span className="text-caption text-muted-foreground">They said they can&apos;t right now: {REASON_LABEL[r.lastReason].toLowerCase()}</span> : null}
            </span>
            <StatusBadge status={r.status} />
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
