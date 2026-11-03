"use client";

import { useMemo, useState } from "react";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { Input } from "@/components/ui/input";
import { BAR_CHOICES_KG, DEFAULT_PLATES_KG, describePlan, platesFor, type PlateConfig } from "@/lib/training/plates";
import { cn } from "@/lib/utils";
import { readPlateConfig, writePlateConfig } from "./prefs";

/** The plates each size is drawn at, so the picture shows the right plates at a glance. Competition colours are not relied on. */
const PLATE_HEIGHT: Record<number, string> = { 25: "h-16", 20: "h-14", 15: "h-12", 10: "h-10", 5: "h-8", 2.5: "h-7", 1.25: "h-6", 0.5: "h-5" };

/**
 * "Which plates?" for a target weight, in kilograms: the bar and the plates you have are yours to set (and are remembered on the
 * phone). It shows one side, because the other is the same.
 */
export function PlateSheet({ open, onOpenChange, initialKg }: { open: boolean; onOpenChange: (o: boolean) => void; initialKg: number | null }) {
  const [config, setConfig] = useState<PlateConfig>(readPlateConfig);
  const [text, setText] = useState(initialKg ? String(initialKg) : "");
  const target = Number(text.replace(",", "."));
  const plan = useMemo(() => platesFor(Number.isFinite(target) ? target : 0, config), [target, config]);
  const update = (next: PlateConfig) => {
    setConfig(next);
    writePlateConfig(next);
  };
  const has = (p: number) => config.plates.includes(p);

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Plate calculator" description="Kilograms. Plates for one side; the other side is the same.">
      <div className="grid gap-4 pb-2">
        <div className="grid gap-1.5">
          <label htmlFor="plate-target" className="text-body font-medium">
            Weight on the bar
          </label>
          <Input id="plate-target" value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="e.g. 82.5" className="h-14 text-center text-title" autoComplete="off" />
        </div>

        <div role="status" aria-live="polite" className="grid gap-3 rounded-2xl bg-brand-soft p-4">
          {Number.isFinite(target) && target > 0 ? (
            <>
              <p className="text-body font-medium text-brand-soft-foreground">{describePlan(plan, config.barKg)}</p>
              {plan.perSide.length > 0 ? (
                <div className="flex items-end gap-1" aria-hidden>
                  <span className="h-3 w-10 rounded-sm bg-muted-foreground/50" />
                  {plan.perSide.flatMap((p) => Array.from({ length: p.count }, (_, i) => <span key={`${p.plate}-${i}`} className={cn("flex w-5 items-center justify-center rounded-sm bg-foreground/80 text-[9px] font-semibold text-background", PLATE_HEIGHT[p.plate] ?? "h-8")}>{p.plate}</span>))}
                </div>
              ) : null}
              {plan.shortByKg > 0 && plan.nearest ? (
                <p className="text-caption text-muted-foreground">
                  {plan.shortByKg} kg short with your plates. Closest: {plan.nearest.below} kg or {plan.nearest.above} kg.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-caption text-muted-foreground">Type a weight to see the plates.</p>
          )}
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-body font-medium">The bar</legend>
          <div className="flex flex-wrap gap-1.5">
            {BAR_CHOICES_KG.map((b) => (
              <button key={b} type="button" aria-pressed={config.barKg === b} onClick={() => update({ ...config, barKg: b })} className={cn("min-h-11 rounded-full border px-4 text-body outline-none focus-visible:ring-3 focus-visible:ring-ring/50", config.barKg === b ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
                {b === 0 ? "No bar" : `${b} kg`}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-body font-medium">Plates you have</legend>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_PLATES_KG.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={has(p)}
                onClick={() => update({ ...config, plates: has(p) ? config.plates.filter((x) => x !== p) : [...config.plates, p].sort((a, b) => b - a) })}
                className={cn("min-h-11 min-w-14 rounded-full border px-3 text-body tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50", has(p) ? "border-primary bg-brand-soft text-brand-soft-foreground" : "bg-card text-muted-foreground line-through")}
              >
                {p}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </BottomSheet>
  );
}
