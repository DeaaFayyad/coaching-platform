"use client";

import { Loader2Icon, SendIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { commentOnSession, deleteSessionComment, toggleReaction } from "@/lib/actions/feedback";
import type { SessionCommentView } from "@/lib/data/feedback";
import { countReactions, type ReactionRow } from "@/lib/feedback/spec";
import { formatDateTime } from "@/lib/format/au";
import { cn } from "@/lib/utils";

/**
 * A few warm reactions on a finished workout, or on one of its personal bests (`recordId`). Tap one to add yours, tap it again to take
 * it back. The number is how many people reacted (the coach and the client at most), never a score.
 */
export function ReactionBar({ sessionId, recordId = null, initial, label = "Reactions" }: { sessionId: string; recordId?: string | null; initial: ReactionRow[]; label?: string }) {
  const [rows, setRows] = useState(initial);
  const [pending, start] = useTransition();
  const counts = countReactions(rows, recordId);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {counts.map((r) => (
        <button
          key={r.key}
          type="button"
          aria-pressed={r.mine}
          aria-label={`${r.label}${r.count > 0 ? `, ${r.count}` : ""}`}
          disabled={pending}
          onClick={() =>
            start(async () => {
              // Show it straight away; put it back if it didn't go through.
              const before = rows;
              setRows(r.mine ? rows.filter((x) => !(x.reaction === r.key && x.recordId === recordId && x.mine)) : [...rows, { reaction: r.key, recordId, mine: true }]);
              const res = await toggleReaction({ session_id: sessionId, record_id: recordId, reaction: r.key });
              if (!res.ok) {
                setRows(before);
                toast.error(res.message);
              }
            })
          }
          className={cn("flex h-10 min-w-12 items-center justify-center gap-1.5 rounded-full border px-3 text-body outline-none focus-visible:ring-3 focus-visible:ring-ring/50", r.mine ? "border-primary bg-brand-soft text-brand-soft-foreground" : "hover:bg-muted")}
        >
          <span aria-hidden>{r.emoji}</span>
          {r.count > 0 ? <span className="text-caption tabular-nums">{r.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Short comments on the workout, from the coach and the client. Each person can remove their own. */
export function SessionComments({ sessionId, initial, viewer, otherName, timeZone = "Australia/Sydney" }: { sessionId: string; initial: SessionCommentView[]; viewer: "coach" | "client"; otherName: string; timeZone?: string }) {
  const [items, setItems] = useState(initial.filter((c) => c.recordId === null));
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const who = (c: SessionCommentView) => (c.mine ? "You" : viewer === "client" ? otherName : otherName);

  return (
    <section aria-labelledby="session-comments" className="grid gap-3">
      <h2 id="session-comments" className="text-headline">
        {viewer === "coach" ? "Comments" : "From your coach"}
      </h2>
      {items.length === 0 ? <p className="text-body text-muted-foreground">{viewer === "coach" ? "Say something about this workout. They'll get a quiet notification." : "Nothing yet. If your coach leaves a comment, it shows up here."}</p> : null}
      <ul className="grid gap-2">
        {items.map((c) => (
          <li key={c.id} className="grid gap-0.5 rounded-xl bg-muted/60 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-caption text-muted-foreground">
                <span className="font-medium text-foreground">{who(c)}</span> · {formatDateTime(c.createdAt, timeZone)}
              </p>
              {c.mine ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove your comment"
                  onClick={() =>
                    start(async () => {
                      const res = await deleteSessionComment({ comment_id: c.id });
                      if (!res.ok) return void toast.error(res.message);
                      setItems((all) => all.filter((x) => x.id !== c.id));
                    })
                  }
                >
                  <Trash2Icon aria-hidden />
                </Button>
              ) : null}
            </div>
            <p className="whitespace-pre-wrap text-body">{c.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await commentOnSession({ session_id: sessionId, body: text });
            if (!res.ok) return setError(res.fieldErrors?.body?.[0] ?? res.message);
            setItems((all) => [...all, res.data as SessionCommentView]);
            setText("");
          });
        }}
      >
        <label htmlFor="session-comment" className="sr-only">
          {viewer === "coach" ? "Write a comment on this workout" : "Reply to your coach"}
        </label>
        <Textarea id="session-comment" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} className="text-base" placeholder={viewer === "coach" ? "Lovely pace on the last set…" : "Reply…"} />
        {error ? (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="h-11 w-fit" disabled={pending || text.trim() === ""}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <SendIcon aria-hidden />} {viewer === "coach" ? "Send comment" : "Send reply"}
        </Button>
      </form>
    </section>
  );
}
