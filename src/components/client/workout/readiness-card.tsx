"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { saveReadiness } from "@/lib/actions/feedback";
import { READINESS, type Readiness, type ReadinessKey, type ReadinessLevel } from "@/lib/readiness/spec";
import { cn } from "@/lib/utils";

/**
 * Three taps, only if you like: how you slept, how sore you are, how much energy you have. It saves when the third is tapped, your coach
 * can see it, and skipping changes nothing. It sits above the exercises and never stands between you and your first set.
 */
export function ReadinessCard({ initial }: { initial: Readiness | null }) {
  const [picked, setPicked] = useState<Partial<Readiness>>(initial ?? {});
  const [saved, setSaved] = useState(initial !== null);
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [problem, setProblem] = useState(false);
  if (hidden) return null;

  const choose = async (key: ReadinessKey, level: ReadinessLevel) => {
    const next = { ...picked, [key]: level };
    setPicked(next);
    setProblem(false);
    if (next.sleep && next.soreness && next.energy) {
      const res = await saveReadiness({ sleep: next.sleep, soreness: next.soreness, energy: next.energy });
      if (res.ok) {
        setSaved(true);
        setEditing(false);
      } else setProblem(true);
    }
  };

  if (saved && !editing)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3 text-body">
        <span className="flex items-center gap-2">
          <CheckIcon className="size-4 text-primary" aria-hidden /> Thanks. Your coach can see how you&apos;re arriving.
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Change
        </Button>
      </div>
    );

  return (
    <section aria-labelledby="readiness-title" className="grid gap-3 rounded-2xl border p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="readiness-title" className="text-body font-semibold">
            How are you arriving today?
          </h2>
          <p className="text-caption text-muted-foreground">Three taps, only if you like. Your coach can see it. Skipping changes nothing.</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => (editing ? setEditing(false) : setHidden(true))}>
          {editing ? "Cancel" : "Skip"}
        </Button>
      </div>
      {READINESS.map((q) => (
        <div key={q.key} role="radiogroup" aria-label={q.label} className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
          <span className="text-caption text-muted-foreground">{q.label}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {q.options.map((label, i) => {
              const level = (i + 1) as ReadinessLevel;
              const on = picked[q.key] === level;
              return (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => void choose(q.key, level)}
                  className={cn("h-11 rounded-lg border px-1 text-body outline-none focus-visible:ring-3 focus-visible:ring-ring/50", on ? "border-primary bg-brand-soft font-medium text-brand-soft-foreground" : "hover:bg-muted")}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {problem ? (
        <p role="alert" className="text-caption text-muted-foreground">
          That didn&apos;t save just now. Tap again whenever you like; nothing else is affected.
        </p>
      ) : null}
    </section>
  );
}
