"use client";

import { DropletIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { setDayType, setWater } from "@/lib/actions/diary";
import type { DayType } from "@/lib/nutrition/types";
import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

/** Training or rest day targets, with "Auto" following the program. */
export function DayTypeControl({ date, current, override, canChoose }: { date: string; current: DayType; override: DayType | null; canChoose: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const options: { value: "auto" | DayType; label: string }[] = [
    { value: "auto", label: "Auto" },
    { value: "training", label: "Training day" },
    { value: "rest", label: "Rest day" },
  ];
  const selected = override ?? "auto";
  if (!canChoose) return null;
  return (
    <div role="group" aria-label={`Targets for today: ${current === "training" ? "training day" : "rest day"}`} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <Button
          key={o.value}
          type="button"
          size="sm"
          variant={selected === o.value ? "default" : "outline"}
          aria-pressed={selected === o.value}
          disabled={pending}
          className="h-9"
          onClick={() =>
            startTransition(async () => {
              const res = await callAction(setDayType({ date, day_type: o.value }));
              if (res) router.refresh();
            })
          }
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

export function WaterTracker({ date, initialMl, targetMl }: { date: string; initialMl: number; targetMl: number }) {
  const router = useRouter();
  const [ml, setMl] = useState(initialMl);
  const [pending, startTransition] = useTransition();

  function change(delta: number) {
    const next = Math.max(0, Math.min(20000, ml + delta));
    const previous = ml;
    setMl(next);
    startTransition(async () => {
      const res = await callAction(setWater({ date, ml: next }));
      if (!res) setMl(previous);
      else router.refresh();
    });
  }

  const pct = Math.min(100, (ml / targetMl) * 100);
  return (
    <section aria-labelledby="water-heading" className="grid gap-3 rounded-2xl border p-4">
      <div className="flex items-baseline justify-between">
        <h2 id="water-heading" className="flex items-center gap-2 font-semibold">
          <DropletIcon className="size-5 text-primary" aria-hidden /> Water
        </h2>
        <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
          {nf.format(ml)} / {nf.format(targetMl)} mL
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Water" aria-valuemin={0} aria-valuemax={targetMl} aria-valuenow={ml}>
        <div className={cn("h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none")} style={{ width: `${pct}%` }} />
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-12 w-12 p-0" disabled={pending || ml === 0} onClick={() => change(-250)} aria-label="Remove 250 millilitres">
          <MinusIcon aria-hidden />
        </Button>
        <Button type="button" className="h-12 flex-1" disabled={pending} onClick={() => change(250)}>
          <PlusIcon aria-hidden /> 250 mL
        </Button>
        <Button type="button" variant="secondary" className="h-12 flex-1" disabled={pending} onClick={() => change(500)}>
          <PlusIcon aria-hidden /> 500 mL
        </Button>
      </div>
    </section>
  );
}
