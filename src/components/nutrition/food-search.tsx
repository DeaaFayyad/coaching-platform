"use client";

import { CheckCircle2Icon, SearchIcon } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { searchFoods } from "@/lib/actions/diary";
import type { FoodItem } from "@/lib/nutrition/providers/types";
import { servingLabel } from "@/lib/nutrition/types";
import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

export function FoodResultRow({ item, onSelect, className }: { item: FoodItem; onSelect: (item: FoodItem) => void; className?: string }) {
  const n = item.nutrients;
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item)}
        className={cn("flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", className)}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {item.brand ? `${item.brand} · ` : ""}
            {servingLabel(item.servingSize, item.servingUnit)} · P {nf.format(n.proteinG)} · C {nf.format(n.carbsG)} · F {nf.format(n.fatG)}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-sm font-semibold tabular-nums">{nf.format(n.kcal)} kcal</span>
          {item.verified ? (
            <Badge variant="secondary" className="gap-1">
              <CheckCircle2Icon aria-hidden /> Verified
            </Badge>
          ) : item.source === "placeholder" ? (
            <Badge variant="outline">Placeholder</Badge>
          ) : null}
        </span>
      </button>
    </li>
  );
}

/** Debounced search across every food provider. Used by the diary and by the coach's recipe and plan builders. */
export function FoodSearch({ onSelect, placeholder = "Search foods, e.g. chicken breast" }: { onSelect: (item: FoodItem) => void; placeholder?: string }) {
  const [results, setResults] = useState<FoodItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  function onChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      latest.current++;
      setResults(null);
      return;
    }
    timer.current = setTimeout(() => {
      const ticket = ++latest.current;
      startTransition(async () => {
        const res = await callAction(searchFoods({ query: value.trim() }));
        if (res && ticket === latest.current) setResults(res.data.items);
      });
    }, 250);
  }

  return (
    <div className="grid gap-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-3.5 size-5 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label="Search foods"
          enterKeyHint="search"
          className="h-12 pl-10 text-base"
        />
      </div>
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {pending ? "Searching…" : results && results.length === 0 ? "No foods found. Try another word, or create your own." : null}
      </div>
      {results && results.length > 0 ? (
        <ul className="grid gap-2" aria-label="Search results">
          {results.map((item) => (
            <FoodResultRow key={`${item.provider}:${item.providerFoodId}`} item={item} onSelect={onSelect} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
