"use client";

import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRIMARY_LABEL, primaryAnswer, type ClientRequest } from "@/lib/requests/rules";
import { oneLine } from "@/lib/requests/spec";

/**
 * A request, brought up inside the workout. Quiet and optional: "Later" puts it away until a natural pause, "Not today" for good
 * (for this workout). Nothing about it stops a set being logged or the workout being finished.
 */
export function RequestPromptCard({ request, coachName, onNow, onLater, onNotToday, lead }: { request: ClientRequest; coachName: string; onNow: () => void; onLater: () => void; onNotToday: () => void; lead?: string }) {
  const first = coachName.split(/\s+/)[0] || "Your coach";
  return (
    <div role="group" aria-label={`${first} asked: ${request.title}`} className="grid gap-2 rounded-xl border border-primary/30 bg-brand-soft p-3">
      <p className="flex items-start gap-2 text-body text-brand-soft-foreground">
        <SendIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="font-medium">{lead ?? `${first} asked for something`}:</span> {request.title}
          {request.instructions ? <span className="block text-caption">{oneLine(request.instructions, 110)}</span> : null}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="h-10" onClick={onNow}>
          {PRIMARY_LABEL[primaryAnswer(request.type)]} now
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-10" onClick={onLater}>
          Later
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-10" onClick={onNotToday}>
          Not today
        </Button>
      </div>
    </div>
  );
}

/** The tick-off items at the bottom of the exercise list: optional, and each one a tap away from being done. */
export function RequestChecklist({ items, isAnswered, coachName, onNow }: { items: ClientRequest[]; isAnswered: (id: string) => boolean; coachName: string; onNow: (r: ClientRequest) => void }) {
  if (items.length === 0) return null;
  const first = coachName.split(/\s+/)[0] || "Your coach";
  return (
    <section aria-labelledby="req-checklist" className="grid gap-2 rounded-2xl border p-3">
      <h2 id="req-checklist" className="text-body font-semibold">
        {first} would love, if you&apos;re up for it
      </h2>
      <ul className="grid gap-1.5">
        {items.map((r) => {
          const sent = isAnswered(r.id);
          return (
            <li key={r.id} className="flex min-h-11 items-center gap-3">
              <CheckCircle2Icon className={sent ? "size-5 shrink-0 text-primary" : "size-5 shrink-0 text-muted-foreground/50"} aria-hidden />
              <span className="min-w-0 flex-1 text-body">
                {r.title}
                <span className="sr-only">{sent ? ", sent" : ", not sent yet"}</span>
              </span>
              {sent ? (
                <span className="text-caption text-muted-foreground">Sent</span>
              ) : (
                <Button type="button" size="sm" variant="outline" className="h-10" onClick={() => onNow(r)}>
                  {PRIMARY_LABEL[primaryAnswer(r.type)]}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the finish sheet lists: anything still open, with "Do it now" or "Later". Saving the workout never waits on it. */
export function FinishRequests({ items, coachName, onNow, onLater }: { items: ClientRequest[]; coachName: string; onNow: (r: ClientRequest) => void; onLater: (r: ClientRequest) => void }) {
  if (items.length === 0) return null;
  const first = coachName.split(/\s+/)[0] || "Your coach";
  return (
    <section aria-labelledby="finish-requests" className="grid gap-2 rounded-2xl border p-4">
      <h3 id="finish-requests" className="text-body font-semibold">
        {first} would love these, if you&apos;re up for it
      </h3>
      <ul className="grid gap-2">
        {items.map((r) => (
          <li key={r.id} className="grid gap-1.5 rounded-xl bg-muted/50 p-3">
            <p className="text-body font-medium">{r.title}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" className="h-10" onClick={() => onNow(r)}>
                Do it now
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-10" onClick={() => onLater(r)}>
                Later
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-caption text-muted-foreground">You can save your workout whenever you like. These wait for you on your Today screen.</p>
    </section>
  );
}
