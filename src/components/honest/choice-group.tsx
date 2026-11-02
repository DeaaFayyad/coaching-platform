"use client";

import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A radio group of large buttons. The chosen one shows a tick as well as a colour, so it never relies on colour alone. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 3,
}: {
  label: string;
  options: { value: T; label: string; hint?: string }[];
  value: T | null;
  onChange: (v: T) => void;
  columns?: 2 | 3;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid gap-2", columns === 2 ? "grid-cols-2" : "grid-cols-3")}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2 text-center text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              selected ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            <span className="flex items-center gap-1">
              {selected ? <CheckIcon className="size-4" aria-hidden /> : null}
              {o.label}
            </span>
            {o.hint ? <span className={cn("text-xs font-normal", selected ? "text-primary-foreground/80" : "text-muted-foreground")}>{o.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Pick several from a short list (up to `max`), as toggle chips. */
export function ChipGroup<T extends string>({ label, options, value, onChange, max }: { label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; max: number }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={!on && value.length >= max}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "inline-flex min-h-11 items-center gap-1 rounded-full border px-4 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
              on ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted",
            )}
          >
            {on ? <CheckIcon className="size-4" aria-hidden /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
