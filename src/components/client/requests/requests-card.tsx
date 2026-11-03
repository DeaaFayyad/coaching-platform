"use client";

import { ChevronRightIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { recordRequestEvent } from "@/lib/actions/requests";
import { PRIMARY_LABEL, primaryAnswer, timingLine, type ClientRequest } from "@/lib/requests/rules";
import { oneLine } from "@/lib/requests/spec";
import { AnswerSheet, CantChips } from "./answer-panel";
import { useRequestUploads } from "./use-request-uploads";

/**
 * What the coach has asked for, with one clear button each. "Not today" puts one away for now and "I can't right now" lets the coach
 * know why with a tap. Nothing here is a deadline: the wording is always "when you're ready".
 */
export function RequestsCard({ requests, today, coachName, surface = "today", heading = "Your coach asked", max = 3, allHref = "/client/requests" }: { requests: ClientRequest[]; today: string; coachName: string; surface?: "today" | "check_in"; heading?: string; max?: number; allHref?: string | null }) {
  const router = useRouter();
  const uploads = useRequestUploads(() => router.refresh());
  const [open, setOpen] = useState<string | null>(null);
  const [away, setAway] = useState<string[]>([]);
  const shown = requests.filter((r) => !away.includes(r.id));
  if (shown.length === 0) return null;
  const list = shown.slice(0, max);
  const current = requests.find((r) => r.id === open) ?? null;
  const first = coachName.split(/\s+/)[0] || "Your coach";

  return (
    <Card aria-labelledby="requests-card-title">
      <CardHeader>
        <CardTitle id="requests-card-title" className="flex items-center gap-2 text-base">
          <SendIcon className="size-5 text-primary" aria-hidden /> {heading}
        </CardTitle>
        <CardDescription>{first} would love these when you&apos;re ready. A few taps is enough.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {list.map((r) => {
          const timing = timingLine(r, today);
          return (
            <div key={r.id} className="grid gap-2 rounded-xl border p-3">
              <div>
                <p className="font-medium">{r.title}</p>
                {r.instructions ? <p className="text-sm text-muted-foreground">{oneLine(r.instructions)}</p> : null}
                {r.status === "needs_redo" ? <p className="text-sm text-muted-foreground">{first} would like another go{r.redoReason ? `: ${oneLine(r.redoReason, 70)}` : "."}</p> : null}
                {timing ? <p className="text-caption text-muted-foreground">{timing}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" className="h-11" onClick={() => setOpen(r.id)}>
                  {PRIMARY_LABEL[primaryAnswer(r.type)]}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11"
                  onClick={() => {
                    setAway((a) => [...a, r.id]);
                    void recordRequestEvent({ request_id: r.id, kind: "passed", surface });
                  }}
                >
                  Not today
                </Button>
              </div>
              <CantChips requestId={r.id} surface={surface} onDone={() => setAway((a) => [...a, r.id])} />
            </div>
          );
        })}
        {allHref ? (
          <Link href={allHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
            {shown.length > list.length ? `See all ${shown.length}` : "See everything you've been asked and sent"} <ChevronRightIcon className="size-4" aria-hidden />
          </Link>
        ) : null}
      </CardContent>
      <AnswerSheet request={current} open={open !== null} onOpenChange={(o) => !o && setOpen(null)} uploads={uploads} surface={surface} onAnswered={() => setOpen(null)} />
    </Card>
  );
}
