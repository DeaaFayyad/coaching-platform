"use client";

import { HeartHandshakeIcon } from "lucide-react";
import { useMemo } from "react";
import { checkTone } from "@/lib/ai/tone";

/**
 * A gentle note under a coach's reply box when the words might land as pressure or shame (D-135). It never blocks
 * sending and is not AI: it is the same plain pattern check the app applies to everything an AI writes. It matters most
 * for replies to someone who has just admitted a slip, so it says what to try instead.
 */
export function ToneHint({ text, className }: { text: string; className?: string }) {
  const issues = useMemo(() => checkTone(text), [text]);
  if (issues.length === 0) return null;
  return (
    <div role="status" className={className ?? "grid gap-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm"}>
      <p className="flex items-center gap-2 font-medium">
        <HeartHandshakeIcon className="size-4 text-primary" aria-hidden /> This might land as pressure
      </p>
      <ul className="grid gap-1 text-muted-foreground">
        {issues.map((i) => (
          <li key={i.id}>
            <span className="font-medium text-foreground">&ldquo;{i.matched}&rdquo;</span>. {i.suggestion}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Just a suggestion. You know this client; send what you think is right.</p>
    </div>
  );
}
