"use client";

import { plural } from "@/lib/format/plural";
import { CheckIcon, Loader2Icon, Trash2Icon, UndoIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AiLabel, RatingButtons } from "@/components/ai/ai-bits";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { approveDigest, discardDigest, rateDigest, saveDigest } from "@/lib/actions/digests";
import { digestSendWarnings, type DigestStats } from "@/lib/digests/types";
import { formatDMY } from "@/lib/format/au";
import { useConfirm } from "@/components/shared/confirm";

export interface DigestView {
  id: string;
  clientName: string;
  weekStart: string;
  status: "draft" | "approved" | "discarded";
  aiAssisted: boolean;
  headline: string;
  wins: string[];
  focus: string[];
  stats: Partial<DigestStats>;
  feedback: -1 | 0 | 1;
}

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 5);

/** The numbers shown beside every digest, computed by code (never by the AI). */
export function StatsRow({ stats }: { stats: Partial<DigestStats> }) {
  const items = [
    stats.sessionsCompleted !== undefined ? `${stats.sessionsCompleted}${stats.sessionsPlanned ? ` of ${stats.sessionsPlanned}` : ""} sessions` : null,
    stats.daysLogged !== undefined ? `${plural(stats.daysLogged, "day")} logged` : null,
    stats.adherencePct != null ? `${stats.adherencePct}% adherence` : null,
    stats.weightChangeKg != null ? `${stats.weightChangeKg > 0 ? "+" : ""}${stats.weightChangeKg} kg` : null,
    stats.checkIn ? (stats.checkIn === "submitted" ? "check-in sent" : stats.checkIn === "missed" ? "check-in missed" : "no check-in") : null,
  ].filter(Boolean) as string[];
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Week in numbers">
      {items.map((i) => (
        <li key={i}>
          <Badge variant="secondary">{i}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** What the client will see, drawn from the fields as they are right now (not from the last save). */
function DigestPreview({ headline, wins, focus, stats }: { headline: string; wins: string[]; focus: string[]; stats: Partial<DigestStats> }) {
  const empty = headline.trim() === "" && wins.length === 0 && focus.length === 0;
  return (
    <section aria-label="What your client will see" className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
      <p className="text-xs font-medium text-muted-foreground">What your client will see</p>
      <StatsRow stats={stats} />
      {empty ? (
        <p className="text-muted-foreground">Nothing written yet, so they would see only the numbers above.</p>
      ) : (
        <>
          {headline.trim() ? <p className="font-medium">{headline}</p> : null}
          {wins.length > 0 ? <ul className="list-disc pl-5">{wins.map((w, i) => <li key={`${i}-${w}`}>{w}</li>)}</ul> : null}
          {focus.length > 0 ? <p className="text-muted-foreground">Focus: {focus.join(" · ")}</p> : null}
        </>
      )}
    </section>
  );
}

export function DigestCard({ d }: { d: DigestView }) {
  const router = useRouter();
  const [headline, setHeadline] = useState(d.headline);
  const [wins, setWins] = useState(d.wins.join("\n"));
  const [focus, setFocus] = useState(d.focus.join("\n"));
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const draft = d.status === "draft";
  const winLines = lines(wins);
  const focusLines = lines(focus);
  const warnings = digestSendWarnings({ headline, wins: winLines, focus: focusLines }, d.stats);

  const run = (fn: () => Promise<unknown>, done?: string) =>
    start(async () => {
      if (await fn()) {
        if (done) router.refresh();
      }
    });

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">
          {d.clientName} <span className="text-sm font-normal text-muted-foreground">· week of {formatDMY(d.weekStart)}</span>
        </CardTitle>
        <span className="flex items-center gap-1.5">
          {d.aiAssisted ? <AiLabel /> : <Badge variant="outline">Numbers only</Badge>}
          <Badge variant={d.status === "approved" ? "default" : "secondary"}>{d.status === "approved" ? "Sent" : d.status === "draft" ? "Draft" : "Discarded"}</Badge>
        </span>
      </CardHeader>
      <CardContent className="grid gap-3">
        {draft ? null : <StatsRow stats={d.stats} />}
        {draft ? (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`h-${d.id}`}>Headline</Label>
              <Input id={`h-${d.id}`} value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={200} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`w-${d.id}`}>Wins (one per line)</Label>
                <Textarea id={`w-${d.id}`} value={wins} onChange={(e) => setWins(e.target.value)} rows={3} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`f-${d.id}`}>Focus for next week (one per line)</Label>
                <Textarea id={`f-${d.id}`} value={focus} onChange={(e) => setFocus(e.target.value)} rows={3} />
              </div>
            </div>
            <DigestPreview headline={headline} wins={winLines} focus={focusLines} stats={d.stats} />
            {warnings.length > 0 ? (
              <p role="note" className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Before you send: </span>
                {warnings.join(" ")}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                disabled={pending || headline.trim() === ""}
                onClick={async () => {
                  // An empty or all-zeros summary is allowed, but never by accident.
                  if (warnings.length > 0 && !(await confirm({ title: "Send it anyway?", description: warnings.join("\n\n"), confirmLabel: "Send anyway", cancelLabel: "Keep editing", destructive: false }))) return;
                  run(async () => {
                    const saved = await callAction(saveDigest({ id: d.id, headline, wins: winLines, focus: focusLines }));
                    if (!saved) return false;
                    return callAction(approveDigest({ id: d.id, confirm_send: warnings.length > 0 }), { success: "Sent to the client" });
                  }, "done");
                }}
              >
                {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <CheckIcon aria-hidden />} Approve and send
              </Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => callAction(saveDigest({ id: d.id, headline, wins: lines(wins), focus: lines(focus) }), { success: "Saved" }))}>
                Save
              </Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => callAction(discardDigest({ id: d.id }), { success: "Discarded" }), "done")}>
                <Trash2Icon aria-hidden /> Discard
              </Button>
              {d.aiAssisted ? <RatingButtons initial={d.feedback} rate={(rating) => rateDigest({ id: d.id, rating })} /> : null}
            </div>
            <p className="text-xs text-muted-foreground">Nothing reaches your client until you press Approve and send.</p>
          </div>
        ) : (
          <div className="grid gap-2 text-sm">
            <p className="font-medium">{d.headline}</p>
            {d.wins.length > 0 ? <ul className="list-disc pl-5">{d.wins.map((w, i) => <li key={`${i}-${w}`}>{w}</li>)}</ul> : null}
            {d.focus.length > 0 ? <p className="text-muted-foreground">Focus: {d.focus.join(" · ")}</p> : null}
            {d.status === "approved" ? (
              <div>
                <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run(() => callAction(discardDigest({ id: d.id }), { success: "Retracted. It's gone from the client's app." }), "done")}>
                  <UndoIcon aria-hidden /> Retract
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
