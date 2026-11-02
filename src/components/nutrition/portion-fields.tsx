"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_PORTIONS, type Portion } from "@/lib/nutrition/portions";

/**
 * Named household measures for a food ("scoop" weighs 30). Submits as repeated `portion_label` / `portion_amount`
 * inputs, which the food form's schema reads as parallel lists. Optional: a food without portions is entered in
 * grams or millilitres as before.
 */
export function PortionFields({ initial = [], errors = [], idPrefix = "portion" }: { initial?: Portion[]; errors?: string[]; idPrefix?: string }) {
  const [rows, setRows] = useState(() => initial.map((p, i) => ({ key: i, label: p.label, amount: String(p.amount) })));
  const [next, setNext] = useState(initial.length);
  const errorId = `${idPrefix}-errors`;

  return (
    <fieldset className="grid gap-2 sm:col-span-2" aria-describedby={errors.length ? errorId : undefined}>
      <legend className="text-sm font-medium">Named portions (optional)</legend>
      <p className="text-xs text-muted-foreground">
        So people can log &ldquo;2 scoops&rdquo; instead of 60 g. Say how much one weighs, in the same unit as the serving above (grams or mL).
      </p>
      {rows.map((r, i) => (
        <div key={r.key} className="grid grid-cols-[1fr_6.5rem_auto] items-center gap-2">
          <Input
            name="portion_label"
            defaultValue={r.label}
            maxLength={40}
            placeholder="e.g. scoop, slice, medium banana"
            aria-label={`Portion ${i + 1} name`}
            className="h-11"
          />
          <Input name="portion_amount" defaultValue={r.amount} inputMode="decimal" placeholder="g or mL" aria-label={`Portion ${i + 1} weight`} className="h-11" />
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove portion ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
            <XIcon aria-hidden />
          </Button>
        </div>
      ))}
      {errors.length ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {errors[0]}
        </p>
      ) : null}
      {rows.length < MAX_PORTIONS ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRows((all) => [...all, { key: next, label: "", amount: "" }]);
              setNext((n) => n + 1);
            }}
          >
            <PlusIcon aria-hidden /> Add a portion
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
