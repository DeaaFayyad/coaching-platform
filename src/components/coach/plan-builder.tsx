"use client";

import { Loader2Icon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { ItemPicker } from "@/components/nutrition/item-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { savePlan } from "@/lib/actions/meal-plans";
import type { PlanView, RecipeView } from "@/lib/data/nutrition";
import { rescaleStored, storedItemNutrients, type StoredItem } from "@/lib/nutrition/stored-item";
import { sumNutrients } from "@/lib/nutrition/totals";
import { unitLabel, type DayType, type Targets } from "@/lib/nutrition/types";
import { mealPlanSchema } from "@/lib/validation/nutrition";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/shared/confirm";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

type Item = StoredItem & { id: string };
interface Meal { id: string; name: string; items: Item[] }
interface Day { id: string; name: string; day_type: DayType | null; meals: Meal[] }
interface Draft { id: string; name: string; notes: string; days: Day[] }

const toDraft = (v: PlanView): Draft => ({
  id: v.plan.id,
  name: v.plan.name,
  notes: v.plan.notes,
  days: v.days.map((d) => ({ id: d.id, name: d.name, day_type: d.day_type, meals: d.meals.map((m) => ({ id: m.id, name: m.name, items: m.items })) })),
});

const dayTotals = (d: Day) => sumNutrients(d.meals.flatMap((m) => m.items.map(storedItemNutrients)));

export function PlanBuilder({
  initial,
  recipes,
  targets,
  clientName,
}: {
  initial: PlanView;
  recipes: RecipeView[];
  /** The assigned client's targets by day type, shown beside each day's totals. */
  targets?: Partial<Record<DayType, Targets>>;
  clientName?: string | null;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [saved, setSaved] = useState(() => JSON.stringify(toDraft(initial)));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const confirm = useConfirm();
  const dirty = JSON.stringify(draft) !== saved;

  const update = useCallback((fn: (d: Draft) => void) => {
    setDraft((cur) => {
      const copy = structuredClone(cur);
      fn(copy);
      return copy;
    });
  }, []);

  const save = useCallback(() => {
    setError(null);
    const parsed = mealPlanSchema.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the plan.");
      return;
    }
    const snapshot = JSON.stringify(draft);
    startSaving(async () => {
      const res = await callAction(savePlan(parsed.data), { success: "Meal plan saved" });
      if (res) setSaved(snapshot);
    });
  }, [draft]);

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
      {clientName ? (
        <Alert>
          <AlertDescription>This is {clientName}&apos;s own copy. Changes you save appear on their Food tab straight away.</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-b pb-3">
        <label htmlFor="plan-name" className="sr-only">
          Plan name
        </label>
        <Input id="plan-name" value={draft.name} maxLength={80} onChange={(e) => update((d) => void (d.name = e.target.value))} className="h-10 min-w-0 flex-1 text-lg font-semibold" />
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

      <Textarea rows={2} maxLength={2000} value={draft.notes} onChange={(e) => update((d) => void (d.notes = e.target.value))} placeholder="Notes for your client (eating out, swaps, hydration…)" aria-label="Plan notes" />

      {draft.days.map((day, di) => {
        const totals = dayTotals(day);
        const target = day.day_type ? targets?.[day.day_type] : undefined;
        return (
          <Card key={day.id}>
            <CardContent className="grid gap-4 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`day-name-${day.id}`}>
                  Day name
                </label>
                <Input id={`day-name-${day.id}`} value={day.name} maxLength={60} onChange={(e) => update((d) => void (d.days[di].name = e.target.value))} className="h-10 min-w-0 flex-1 font-medium" />
                <label className="sr-only" htmlFor={`day-type-${day.id}`}>
                  Applies to
                </label>
                <select
                  id={`day-type-${day.id}`}
                  value={day.day_type ?? ""}
                  onChange={(e) => update((d) => void (d.days[di].day_type = (e.target.value || null) as DayType | null))}
                  className="h-10 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
                >
                  <option value="">Any day</option>
                  <option value="training">Training days</option>
                  <option value="rest">Rest days</option>
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${day.name}`}
                  onClick={async () => {
                    if (day.meals.some((m) => m.items.length > 0) && !(await confirm({ title: `Remove ${day.name}?`, description: "Everything in it goes with it.", confirmLabel: "Remove" }))) return;
                    update((d) => void d.days.splice(di, 1));
                  }}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm" aria-label={`${day.name} totals`}>
                <span className="font-semibold tabular-nums">{nf.format(totals.kcal)} kcal</span>
                <span className="text-muted-foreground">
                  P {nf1.format(totals.proteinG)} · C {nf1.format(totals.carbsG)} · F {nf1.format(totals.fatG)}
                </span>
                {target ? (
                  <Badge variant="outline" className={cn("ml-auto tabular-nums", Math.abs(totals.kcal - target.kcal) / target.kcal > 0.1 && "border-amber-500 text-amber-700 dark:text-amber-300")}>
                    Target {nf.format(target.kcal)} kcal · P {nf.format(target.proteinG)}
                  </Badge>
                ) : null}
              </div>

              {day.meals.map((meal, mi) => (
                <div key={meal.id} className="grid gap-2 rounded-xl border p-3">
                  <div className="flex items-center gap-2">
                    <label className="sr-only" htmlFor={`meal-name-${meal.id}`}>
                      Meal name
                    </label>
                    <Input id={`meal-name-${meal.id}`} value={meal.name} maxLength={40} onChange={(e) => update((d) => void (d.days[di].meals[mi].name = e.target.value))} className="h-9 min-w-0 flex-1" />
                    <span className="text-sm tabular-nums text-muted-foreground">{nf.format(meal.items.reduce((a, i) => a + i.kcal, 0))} kcal</span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${meal.name}`} onClick={() => update((d) => void d.days[di].meals.splice(mi, 1))}>
                      <Trash2Icon aria-hidden />
                    </Button>
                  </div>
                  {meal.items.length > 0 ? (
                    <ul className="grid gap-1.5">
                      {meal.items.map((item, ii) => (
                        <li key={item.id} className="flex items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">{item.name}</span>
                          <label className="sr-only" htmlFor={`q-${item.id}`}>
                            Amount of {item.name}
                          </label>
                          <Input
                            id={`q-${item.id}`}
                            type="number"
                            inputMode="decimal"
                            min={0.1}
                            step="any"
                            value={item.quantity}
                            className="h-8 w-20 text-center"
                            onChange={(e) => {
                              const q = Number(e.target.value);
                              if (Number.isFinite(q) && q > 0) update((d) => void (d.days[di].meals[mi].items[ii] = { ...rescaleStored(d.days[di].meals[mi].items[ii], q) }));
                            }}
                          />
                          <span className="w-9 text-muted-foreground">{item.recipe_id ? (item.quantity === 1 ? "serve" : "serves") : unitLabel(item.unit, item.quantity)}</span>
                          <span className="w-16 text-right tabular-nums text-muted-foreground">{nf.format(item.kcal)}</span>
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${item.name}`} onClick={() => update((d) => void d.days[di].meals[mi].items.splice(ii, 1))}>
                            <Trash2Icon aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nothing planned yet.</p>
                  )}
                  <div>
                    <ItemPicker recipes={recipes} label="Add food or recipe" onPick={(item) => update((d) => void d.days[di].meals[mi].items.push({ ...item, id: crypto.randomUUID() }))} />
                  </div>
                </div>
              ))}

              <div>
                <Button type="button" variant="outline" size="sm" disabled={day.meals.length >= 12} onClick={() => update((d) => void d.days[di].meals.push({ id: crypto.randomUUID(), name: `Meal ${d.days[di].meals.length + 1}`, items: [] }))}>
                  <PlusIcon aria-hidden /> Add meal
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}

      <div>
        <Button type="button" variant="outline" disabled={draft.days.length >= 14} onClick={() => update((d) => void d.days.push({ id: crypto.randomUUID(), name: `Day ${d.days.length + 1}`, day_type: null, meals: ["Breakfast", "Lunch", "Dinner", "Snacks"].map((n) => ({ id: crypto.randomUUID(), name: n, items: [] })) }))}>
          <PlusIcon aria-hidden /> Add day
        </Button>
      </div>
    </div>
  );
}
