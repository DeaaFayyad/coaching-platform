"use client";

import { Loader2Icon, SaveIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { ItemPicker } from "@/components/nutrition/item-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveRecipe } from "@/lib/actions/meal-plans";
import type { RecipeView } from "@/lib/data/nutrition";
import { recipeTotals, rescaleStored } from "@/lib/nutrition/stored-item";
import { unitLabel } from "@/lib/nutrition/types";
import { recipeSchema } from "@/lib/validation/nutrition";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

export function RecipeBuilder({ initial }: { initial: RecipeView }) {
  const [recipe, setRecipe] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const dirty = JSON.stringify(recipe) !== saved;
  const { total, perServing } = recipeTotals(recipe.items, recipe.servings);

  const save = useCallback(() => {
    setError(null);
    const parsed = recipeSchema.safeParse({ id: recipe.id, name: recipe.name, servings: recipe.servings, notes: recipe.notes, items: recipe.items });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the recipe.");
      return;
    }
    const snapshot = JSON.stringify(recipe);
    startSaving(async () => {
      const res = await callAction(saveRecipe(parsed.data), { success: "Recipe saved" });
      if (res) setSaved(snapshot);
    });
  }, [recipe]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "s" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        save();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3 border-b pb-3">
        <label htmlFor="recipe-name" className="sr-only">
          Recipe name
        </label>
        <Input id="recipe-name" value={recipe.name} maxLength={80} onChange={(e) => setRecipe({ ...recipe, name: e.target.value })} className="h-10 min-w-0 flex-1 text-lg font-semibold" />
        <span className="text-sm text-muted-foreground" role="status">
          {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <Button onClick={save} disabled={saving || !dirty}>
          {saving ? <Loader2Icon className="animate-spin" aria-hidden /> : <SaveIcon aria-hidden />} Save
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="grid gap-4 pt-4 sm:grid-cols-[10rem_1fr]">
          <div className="grid gap-1.5">
            <Label htmlFor="servings">Makes (servings)</Label>
            <Input
              id="servings"
              type="number"
              inputMode="decimal"
              min={0.5}
              step={0.5}
              value={recipe.servings}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n > 0) setRecipe({ ...recipe, servings: Math.min(100, n) });
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="recipe-notes">Method and notes</Label>
            <Textarea id="recipe-notes" rows={3} maxLength={2000} value={recipe.notes} onChange={(e) => setRecipe({ ...recipe, notes: e.target.value })} />
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby="ingredients-heading" className="grid gap-3">
        <div className="flex items-center justify-between">
          <h2 id="ingredients-heading" className="text-lg font-semibold">
            Ingredients
          </h2>
          <ItemPicker label="Add ingredient" onPick={(item) => setRecipe({ ...recipe, items: [...recipe.items, { ...item, id: crypto.randomUUID() }] })} />
        </div>
        {recipe.items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No ingredients yet.</p>
        ) : (
          <ul className="grid gap-2">
            {recipe.items.map((item, i) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {nf.format(item.kcal)} kcal · P {nf1.format(item.protein_g)} · C {nf1.format(item.carbs_g)} · F {nf1.format(item.fat_g)}
                  </p>
                </div>
                <Label htmlFor={`qty-${item.id}`} className="sr-only">
                  Amount of {item.name}
                </Label>
                <Input
                  id={`qty-${item.id}`}
                  type="number"
                  inputMode="decimal"
                  min={0.1}
                  step="any"
                  value={item.quantity}
                  className="h-9 w-24 text-center"
                  onChange={(e) => {
                    const q = Number(e.target.value);
                    if (Number.isFinite(q) && q > 0) setRecipe({ ...recipe, items: recipe.items.map((x, j) => (j === i ? { ...rescaleStored(x, q), id: x.id } : x)) });
                  }}
                />
                <span className="w-10 text-sm text-muted-foreground">{unitLabel(item.unit, item.quantity)}</span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${item.name}`} onClick={() => setRecipe({ ...recipe, items: recipe.items.filter((_, j) => j !== i) })}>
                  <Trash2Icon aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-2">
          {[
            ["Whole recipe", total],
            ["Per serving", perServing],
          ].map(([label, n]) => {
            const v = n as typeof total;
            return (
              <div key={label as string} className="rounded-lg bg-muted p-3">
                <p className="text-sm font-medium">{label as string}</p>
                <p className="text-2xl font-semibold tabular-nums">{nf.format(v.kcal)} kcal</p>
                <p className="text-sm text-muted-foreground">
                  P {nf1.format(v.proteinG)} g · C {nf1.format(v.carbsG)} g · F {nf1.format(v.fatG)} g
                </p>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
