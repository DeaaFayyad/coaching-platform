"use client";

import { AlertTriangleIcon, RefreshCwIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { AiLabel, RatingButtons } from "@/components/ai/ai-bits";
import type { InboxAiProps } from "@/components/ai/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { generateBriefAction, rateInsightAction } from "@/lib/actions/ai";
import type { Brief } from "@/lib/ai/schemas";
import { SAFETY_LABELS } from "@/lib/safety/screen";
import { THEME_LABELS, type Theme } from "@/lib/ai/themes";
import { cn } from "@/lib/utils";

type View =
  | { kind: "loading" }
  | { kind: "ok"; brief: Brief; insightId: string | null; model: string; rating: -1 | 0 | 1 }
  | { kind: "unavailable"; message: string; reason?: string };

const SENTIMENT: Record<Brief["sentiment"], string> = { positive: "Sounds upbeat", neutral: "Sounds neutral", negative: "Sounds low" };

/**
 * (a) + (f): the AI brief for one check-in. It writes itself when the check-in opens, never blocks the page, and
 * degrades to a plain sentence if AI is off, limited, or fails: the answers and trends below are always the full picture.
 */
/**
 * `flagged` is every category the page already shows as a safety flag. The AI line below only adds what the banner above
 * does not say, so a flagged check-in doesn't announce the same thing twice.
 */
export function AiBriefPanel({ checkInId, ai, flagged = [] }: { checkInId: string; ai: InboxAiProps; flagged?: string[] }) {
  const [view, setView] = useState<View>(() =>
    ai.stored ? { kind: "ok", brief: ai.stored.brief, insightId: ai.stored.insightId, model: ai.stored.model, rating: ai.stored.rating } : ai.availability.available ? { kind: "loading" } : { kind: "unavailable", message: ai.availability.message ?? "AI isn't available.", reason: ai.availability.reason },
  );
  const [, start] = useTransition();

  const generate = (fresh: boolean) =>
    start(async () => {
      const res = await generateBriefAction({ check_in_id: checkInId, fresh });
      if (!res.ok) return setView({ kind: "unavailable", message: res.message });
      const out = res.data;
      setView(out.status === "ok" ? { kind: "ok", brief: out.brief, insightId: out.insightId, model: out.model, rating: 0 } : { kind: "unavailable", message: out.message, reason: out.reason });
    });

  // Opening a check-in that has no stored brief writes one. (State is only set after the await, never synchronously here.)
  useEffect(() => {
    if (view.kind === "loading") generate(false);
    // Runs once for this check-in (the panel is keyed by it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const themes = (view.kind === "ok" ? view.brief.themes : ai.ruleThemes).filter((t): t is Theme => t in THEME_LABELS);

  return (
    <Card aria-labelledby="ai-brief-title" aria-busy={view.kind === "loading"}>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle id="ai-brief-title" className="flex items-center gap-2 text-base">
          <SparklesIcon className="size-4" aria-hidden /> Brief
        </CardTitle>
        {view.kind === "ok" ? (
          <span className="flex items-center gap-1">
            <AiLabel model={view.model} />
            {view.insightId ? <RatingButtons initial={view.rating} rate={(rating) => rateInsightAction({ id: view.insightId as string, rating })} /> : null}
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Write a new brief" onClick={() => (setView({ kind: "loading" }), generate(true))}>
              <RefreshCwIcon aria-hidden />
            </Button>
          </span>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {view.kind === "loading" ? (
          <div className="grid gap-2" role="status">
            <span className="sr-only">Writing a brief…</span>
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        ) : null}

        {view.kind === "unavailable" ? (
          <p className="text-muted-foreground">
            {view.message}{" "}
            {view.reason === "disabled" ? (
              <Link href="/coach/settings" className="underline underline-offset-4">
                Settings
              </Link>
            ) : null}
          </p>
        ) : null}

        {view.kind === "ok" ? (
          <>
            <p className="font-medium">{view.brief.headline}</p>
            {view.brief.needs_attention.filter((c) => !flagged.includes(c)).length > 0 ? (
              <p className="flex flex-wrap items-center gap-2 text-destructive">
                <AlertTriangleIcon className="size-4" aria-hidden /> The AI also picked up:
                {view.brief.needs_attention.filter((c) => !flagged.includes(c)).map((c) => (
                  <Badge key={c} variant="destructive">
                    {SAFETY_LABELS[c]}
                  </Badge>
                ))}
                <span className="text-xs text-muted-foreground">Needs your personal attention.</span>
              </p>
            ) : null}
            {view.brief.wins.length > 0 || view.brief.struggles.length > 0 ? (
              <ul className="grid gap-1">
                {view.brief.wins.map((w, i) => (
                  <li key={`${i}-${w}`} className="flex gap-2">
                    <span aria-hidden className="text-primary">+</span>
                    <span className="sr-only">Went well: </span>
                    {w}
                  </li>
                ))}
                {view.brief.struggles.map((w, i) => (
                  <li key={`${i}-${w}`} className="flex gap-2">
                    <span aria-hidden className="text-muted-foreground">–</span>
                    <span className="sr-only">Was hard: </span>
                    {w}
                  </li>
                ))}
              </ul>
            ) : null}
            {view.brief.talking_point ? (
              <p className="rounded-lg bg-muted p-2.5">
                <span className="font-medium">Something to raise: </span>
                {view.brief.talking_point}
              </p>
            ) : null}
          </>
        ) : null}

        {themes.length > 0 || view.kind === "ok" ? (
          <div className={cn("flex flex-wrap items-center gap-1.5", view.kind === "ok" && "border-t pt-2")}>
            {themes.map((t) => (
              <Badge key={t} variant="secondary">
                {THEME_LABELS[t]}
              </Badge>
            ))}
            {view.kind === "ok" ? <span className="text-xs text-muted-foreground">{SENTIMENT[view.brief.sentiment]}</span> : themes.length > 0 ? <span className="text-xs text-muted-foreground">matched by keywords</span> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
