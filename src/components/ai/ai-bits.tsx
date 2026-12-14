"use client";

import { SparklesIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { useStandInAi } from "@/components/ai/stand-in";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { parseMarkdown } from "@/lib/ai/markdown";
import type { ActionResult } from "@/lib/actions/action-state";
import { cn } from "@/lib/utils";

/** Every AI output carries this, so nobody mistakes it for the coach's own words or for the app's arithmetic. */
export function AiLabel({ model, className }: { model?: string; className?: string }) {
  // Stand-in text must never pass for a model's: say so wherever the label appears.
  const standIn = useStandInAi() || model === "mock";
  if (standIn) {
    return (
      <Badge variant="outline" className={cn("gap-1", className)} title="Made-up sample output from the stand-in provider. No AI model was called.">
        <SparklesIcon aria-hidden /> Sample AI text
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn("gap-1", className)} title={model ? `Written by an AI model (${model}). Check it before relying on it.` : "Written by an AI model. Check it before relying on it."}>
      <SparklesIcon aria-hidden /> AI-generated
    </Badge>
  );
}

/** Thumbs up / down on an AI output. Clicking the same one again clears it. */
export function RatingButtons({ initial = 0, rate }: { initial?: -1 | 0 | 1; rate: (rating: -1 | 0 | 1) => Promise<ActionResult<unknown>> }) {
  const [value, setValue] = useState<-1 | 0 | 1>(initial);
  const [pending, start] = useTransition();
  const choose = (next: -1 | 1) => {
    const target = value === next ? 0 : next;
    start(async () => {
      if (await callAction(rate(target))) setValue(target);
    });
  };
  return (
    <span className="inline-flex items-center gap-0.5" role="group" aria-label="Was this useful?">
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Useful" aria-pressed={value === 1} disabled={pending} onClick={() => choose(1)}>
        <ThumbsUpIcon className={cn(value === 1 && "fill-current")} aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Not useful" aria-pressed={value === -1} disabled={pending} onClick={() => choose(-1)}>
        <ThumbsDownIcon className={cn(value === -1 && "fill-current")} aria-hidden />
      </Button>
    </span>
  );
}

/** Renders the limited markdown from parseMarkdown as plain React text nodes: model output never becomes HTML. */
export function SafeMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("grid gap-2 text-sm", className)}>
      {parseMarkdown(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i} className="whitespace-pre-wrap break-words">
            {b.inline.map((r, j) => (r.bold ? <strong key={j}>{r.text}</strong> : <span key={j}>{r.text}</span>))}
          </p>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, k) => (
              <li key={k} className="break-words">
                {item.map((r, j) => (r.bold ? <strong key={j}>{r.text}</strong> : <span key={j}>{r.text}</span>))}
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
