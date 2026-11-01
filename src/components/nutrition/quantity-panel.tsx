"use client";

import { StarIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FoodItem } from "@/lib/nutrition/providers/types";
import { scaleNutrients } from "@/lib/nutrition/scale";
import { servingLabel, unitLabel } from "@/lib/nutrition/types";
import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

/** Pick how much of a food, with a live nutrient preview computed by the same code the server uses. */
export function QuantityPanel({
  item,
  initialQuantity,
  actionLabel,
  pending,
  onConfirm,
  onBack,
  favourite,
  onToggleFavourite,
}: {
  item: FoodItem;
  initialQuantity?: number;
  actionLabel: string;
  pending?: boolean;
  onConfirm: (quantity: number) => void;
  onBack: () => void;
  favourite?: boolean;
  onToggleFavourite?: () => void;
}) {
  const [text, setText] = useState(String(initialQuantity ?? item.servingSize));
  const quantity = Number(text.replace(",", "."));
  const valid = Number.isFinite(quantity) && quantity > 0 && quantity <= 100000;
  const preview = useMemo(() => (valid ? scaleNutrients({ servingSize: item.servingSize, nutrients: item.nutrients }, quantity) : null), [valid, quantity, item]);
  const inputId = `qty-${item.providerFoodId}`;

  return (
    <div className="grid gap-4">
      <button type="button" onClick={onBack} className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← Back
      </button>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold leading-tight">{item.name}</h3>
          <p className="text-sm text-muted-foreground">
            {item.brand ? `${item.brand} · ` : ""}per {servingLabel(item.servingSize, item.servingUnit)}
            {item.source === "placeholder" ? " · placeholder values" : item.verified ? " · verified" : ""}
          </p>
        </div>
        {onToggleFavourite ? (
          <Button type="button" variant="ghost" size="icon-lg" onClick={onToggleFavourite} aria-pressed={favourite} aria-label={favourite ? "Remove from favourites" : "Add to favourites"}>
            <StarIcon className={cn("size-6", favourite && "fill-primary text-primary")} aria-hidden />
          </Button>
        ) : null}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={inputId}>Amount ({unitLabel(item.servingUnit, 2)})</Label>
        <Input id={inputId} value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" className="h-14 text-center text-2xl" aria-invalid={!valid} />
        <div className="flex flex-wrap gap-2 pt-1">
          {(item.servingUnit === "piece" ? [0.5, 1, 2, 3] : [0.5, 1, 1.5, 2]).map((m) => (
            <Button key={m} type="button" variant="outline" className="h-10" onClick={() => setText(String(Math.round(item.servingSize * m * 100) / 100))}>
              {m === 1 ? "1 serve" : `${m}×`}
            </Button>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-4 gap-2 rounded-xl bg-muted p-3 text-center" aria-live="polite">
        {[
          ["Calories", preview?.kcal, ""],
          ["Protein", preview?.proteinG, "g"],
          ["Carbs", preview?.carbsG, "g"],
          ["Fat", preview?.fatG, "g"],
        ].map(([label, value, unit]) => (
          <div key={label as string}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {value === undefined ? "–" : nf.format(value as number)}
              <span className="text-xs font-normal">{unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      <Button type="button" className="h-14 text-base" disabled={!valid || pending} aria-busy={pending} onClick={() => onConfirm(quantity)}>
        {actionLabel}
      </Button>
    </div>
  );
}
