"use client";

import { Loader2Icon, SearchIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { AiLabel, RatingButtons, SafeMarkdown } from "@/components/ai/ai-bits";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { askDataAction, rateInsightAction } from "@/lib/actions/ai";
import type { AskFeatureOutcome } from "@/lib/ai/features/ask";
import { MAX_QUESTION_CHARS } from "@/lib/ai/limits-constants";

const SUGGESTIONS = ["Who is most likely to slip away this week?", "Who missed a check-in in the last two weeks?", "Has anyone written about sleep or stress recently?", "Whose weight is going the wrong way for their goal?"];

const sourceHref = (c: { kind: "client" | "check_in"; id: string }) => (c.kind === "client" ? `/coach/clients/${c.id}` : `/coach/inbox?filter=all&open=${c.id}`);

/** "Ask your data": a question in, an answer out with every claim tied to a source the tools actually returned. */
export function AskPanel({ available, unavailableMessage }: { available: boolean; unavailableMessage?: string }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<{ q: string; out: AskFeatureOutcome } | null>(null);
  const [pending, start] = useTransition();

  const submit = (q: string) => {
    const text = q.trim();
    if (text.length < 3 || pending) return;
    start(async () => {
      const res = await callAction(askDataAction({ question: text }));
      if (res) setResult({ q: text, out: res.data });
    });
  };

  return (
    <div className="grid max-w-3xl gap-4">
      {!available ? (
        <p id="ask-unavailable" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {unavailableMessage}{" "}
          <Link href="/coach/settings" className="underline underline-offset-4">
            Settings
          </Link>
        </p>
      ) : null}

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(question);
        }}
      >
        <label htmlFor="ask-q" className="sr-only">
          Ask about your clients
        </label>
        <Textarea id="ask-q" value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} maxLength={MAX_QUESTION_CHARS} placeholder={available ? "Ask about your clients…" : "Ask is switched off (see above)"} disabled={!available} aria-describedby={available ? undefined : "ask-unavailable"} className="text-base" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!available || pending || question.trim().length < 3} aria-busy={pending} aria-describedby={available ? undefined : "ask-unavailable"}>
            {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <SearchIcon aria-hidden />} Ask
          </Button>
          <span className="text-xs text-muted-foreground">Read-only: it can look things up, never change or send anything.</span>
        </div>
      </form>

      {available && !result && !pending ? (
        <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
          {SUGGESTIONS.map((s) => (
            <Button key={s} type="button" variant="outline" size="sm" onClick={() => (setQuestion(s), submit(s))}>
              {s}
            </Button>
          ))}
        </div>
      ) : null}

      {pending ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" aria-hidden /> Looking through your clients&apos; data…
        </p>
      ) : null}

      {result && !pending ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <SparklesIcon className="size-4" aria-hidden /> {result.q}
            </CardTitle>
            {result.out.status === "ok" ? (
              <span className="flex items-center gap-1">
                <AiLabel />
                {result.out.insightId ? <RatingButtons rate={(rating) => rateInsightAction({ id: result.out.status === "ok" ? (result.out.insightId as string) : "", rating })} /> : null}
              </span>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-3">
            {result.out.status === "ok" ? (
              <>
                <SafeMarkdown text={result.out.answer.answer_markdown} />
                {!result.out.answer.could_answer ? <p className="text-xs text-muted-foreground">The data didn&apos;t fully answer this.</p> : null}
                {result.out.citations.length > 0 ? (
                  <div className="border-t pt-3">
                    <p className="mb-1.5 text-xs font-medium text-muted-foreground">Sources</p>
                    <ul className="flex flex-wrap gap-2">
                      {result.out.citations.map((c) => (
                        <li key={`${c.kind}:${c.id}`}>
                          <Link href={sourceHref(c)} className="inline-flex rounded-full border px-2.5 py-1 text-xs underline-offset-4 hover:bg-muted hover:underline">
                            {c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{result.out.message}</p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
