import { BookOpenTextIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { JournalView, LogActivity, QuickLogView } from "@/lib/data/honest";
import { formatDateTime, formatWeekdayDM } from "@/lib/format/au";
import { JOURNAL_THEME_LABELS, LOG_REASON_LABELS, LOG_STATE_LABELS, type JournalTheme } from "@/lib/honest/constants";

type Item = { at: string; kind: "journal"; j: JournalView } | { at: string; kind: "quick"; q: QuickLogView };

/**
 * What the client has chosen to share and the seal has let through: shared journal notes and quick logs. Whatever is
 * still sealed or marked "Just for me" is not here, and nothing on this panel says whether any exists. The one thing a
 * coach may know before release is THAT the client logged, as a count.
 */
export function ClientNotes({ firstName, journal, quickLogs, activity, release }: { firstName: string; journal: JournalView[]; quickLogs: QuickLogView[]; activity: LogActivity | undefined; release: "at_check_in" | "immediately" }) {
  const items: Item[] = [...journal.map((j): Item => ({ at: j.createdAt, kind: "journal", j })), ...quickLogs.map((q): Item => ({ at: q.createdAt, kind: "quick", q }))].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpenTextIcon className="size-5 text-primary" aria-hidden /> Notes from {firstName}
        </CardTitle>
        <CardDescription>
          {release === "immediately" ? `You can read what ${firstName} shares as soon as they write it.` : `You can read what ${firstName} shares once they send their check-in.`} Anything they keep to themselves stays private, and no AI tool reads it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          {activity && activity.daysLogged > 0 ? `${firstName} has logged how days went on ${activity.daysLogged} of the last 7 days.` : `${firstName} hasn't shared a quick log in the last 7 days.`}
        </p>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to read yet.</p>
        ) : (
          <ul className="grid gap-2">
            {items.map((it) =>
              it.kind === "journal" ? (
                <li key={`j-${it.j.id}`} className="grid gap-1 rounded-xl border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <time dateTime={it.j.createdAt}>{formatDateTime(it.j.createdAt)}</time>
                    <Badge variant="outline">Note</Badge>
                  </div>
                  <p className="whitespace-pre-wrap break-words">{it.j.body}</p>
                  {it.j.themes.length ? <p className="text-xs text-muted-foreground">{it.j.themes.map((t) => JOURNAL_THEME_LABELS[t as JournalTheme] ?? t).join(" · ")}</p> : null}
                </li>
              ) : (
                <li key={`q-${it.q.id}`} className="grid gap-1 rounded-xl border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{formatWeekdayDM(it.q.date, true)}</span>
                    <Badge variant="outline">Quick log</Badge>
                  </div>
                  <p>{[it.q.training ? `Training: ${LOG_STATE_LABELS[it.q.training].toLowerCase()}` : null, it.q.nutrition ? `Food: ${LOG_STATE_LABELS[it.q.nutrition].toLowerCase()}` : null].filter(Boolean).join(" · ")}</p>
                  {it.q.reasons.length ? <p className="text-xs text-muted-foreground">{it.q.reasons.map((r) => LOG_REASON_LABELS[r]).join(" · ")}</p> : null}
                  {it.q.note ? <p className="whitespace-pre-wrap break-words">{it.q.note}</p> : null}
                </li>
              ),
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
