"use client";

import { BookmarkPlusIcon, CopyIcon, FlagIcon, PencilIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyDay, deleteEntry, saveMeal, updateEntry } from "@/lib/actions/diary";
import type { QuickPick, SavedMealView } from "@/lib/data/nutrition";
import type { DiaryEntry } from "@/lib/nutrition/entries";
import { amountText } from "@/lib/nutrition/portions";
import { MEAL_LABEL, MEALS, unitLabel, type MealType, type Nutrients } from "@/lib/nutrition/types";
import { addDays } from "@/lib/format/au";
import { AddFoodSheet } from "./add-food-sheet";
import { usePrompt } from "@/components/shared/confirm";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

function EditEntryDialog({ entry, open, onOpenChange }: { entry: DiaryEntry; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [qty, setQty] = useState(String(entry.quantity));
  const [kcal, setKcal] = useState(String(entry.nutrients.kcal));
  const [meal, setMeal] = useState<MealType>(entry.meal);
  const [pending, startTransition] = useTransition();
  const n = (s: string) => Number(s.replace(",", "."));

  function save() {
    startTransition(async () => {
      const input = entry.isQuickAdd ? { id: entry.id, meal, kcal: n(kcal) } : { id: entry.id, meal, quantity: n(qty) };
      const res = await callAction(updateEntry(input), { success: "Updated" });
      if (res) {
        onOpenChange(false);
        router.refresh();
      }
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await callAction(deleteEntry({ id: entry.id }), { success: "Removed" });
      if (res) {
        onOpenChange(false);
        router.refresh();
      }
    });
  }

  const valid = entry.isQuickAdd ? Number.isFinite(n(kcal)) && n(kcal) >= 0 : Number.isFinite(n(qty)) && n(qty) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{entry.name}</DialogTitle>
          <DialogDescription>Change the amount or move it to another meal.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {entry.isQuickAdd ? (
            <div className="grid gap-1.5">
              <Label htmlFor="edit-kcal">Calories (kcal)</Label>
              <Input id="edit-kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} inputMode="decimal" className="h-12 text-base" />
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="edit-qty">Amount ({unitLabel(entry.unit, 2)})</Label>
              <Input id="edit-qty" value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="h-12 text-base" />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="edit-meal">Meal</Label>
            <select id="edit-meal" value={meal} onChange={(e) => setMeal(e.target.value as MealType)} className="h-12 rounded-lg border border-input bg-transparent px-2.5 text-base dark:bg-input/30">
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {MEAL_LABEL[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <Button className="h-12 flex-1" onClick={save} disabled={!valid || pending}>
              Save
            </Button>
            <Button variant="outline" className="h-12" onClick={remove} disabled={pending}>
              Remove
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EntryRow({ entry, readOnly }: { entry: DiaryEntry; readOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const n = entry.nutrients;
  const body = (
    <>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">{entry.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {entry.isQuickAdd ? "Quick add" : amountText(entry)} · P {nf.format(n.proteinG)} · C {nf.format(n.carbsG)} · F {nf.format(n.fatG)}
        </span>
        {entry.flagged ? (
          <span className="mt-1 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300">
            <FlagIcon className="mt-0.5 size-3 shrink-0" aria-hidden /> <span>Your coach flagged this{entry.flagReason ? `: ${entry.flagReason}` : ""}</span>
          </span>
        ) : null}
        {entry.coachEdited ? <Badge variant="outline" className="mt-1">Corrected by your coach</Badge> : null}
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{nf.format(n.kcal)}</span>
      {readOnly ? null : <PencilIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  );
  if (readOnly) return <li className="flex items-center gap-3 rounded-xl border px-3 py-2">{body}</li>;
  return (
    <li>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
        {/* Named by what is on it (name and amounts), with the action in front: a label of its own would hide the amounts. */}
        <span className="sr-only">Edit </span>
        {body}
      </button>
      {open ? <EditEntryDialog entry={entry} open={open} onOpenChange={setOpen} /> : null}
    </li>
  );
}

function SaveMealButton({ date, meal }: { date: string; meal: MealType }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const prompt = usePrompt();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11"
      disabled={pending}
      onClick={async () => {
        const name = await prompt({ title: "Save this meal", label: "Name it, so you can add it again in one tap", defaultValue: MEAL_LABEL[meal], confirmLabel: "Save" });
        if (!name) return;
        startTransition(async () => {
          const res = await callAction(saveMeal({ date, meal, name }), { success: "Meal saved" });
          if (res) router.refresh();
        });
      }}
    >
      <BookmarkPlusIcon aria-hidden /> Save meal
    </Button>
  );
}

function CopyButton({ date, meal }: { date: string; meal: MealType }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await callAction(copyDay({ from: addDays(date, -1), to: date, meal }));
          if (res) {
            router.refresh();
          }
        })
      }
    >
      <CopyIcon aria-hidden /> Copy yesterday
    </Button>
  );
}

/** One meal of the diary: its entries, an add button and meal-level shortcuts. */
export function DiaryMeal({
  meal,
  date,
  entries,
  total,
  recents,
  favourites,
  savedMeals,
  barcodeEnabled,
}: {
  meal: MealType;
  date: string;
  entries: DiaryEntry[];
  total: Nutrients;
  recents: QuickPick[];
  favourites: QuickPick[];
  savedMeals: SavedMealView[];
  barcodeEnabled: boolean;
}) {
  return (
    <section aria-labelledby={`meal-${meal}`} className="grid gap-2">
      <div className="flex items-baseline justify-between">
        <h2 id={`meal-${meal}`} className="text-lg font-semibold">
          {MEAL_LABEL[meal]}
        </h2>
        <span className="text-sm tabular-nums text-muted-foreground">{nf.format(total.kcal)} kcal</span>
      </div>
      {entries.length > 0 ? (
        <ul className="grid gap-2">
          {entries.map((e) => (
            <EntryRow key={e.id} entry={e} />
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <AddFoodSheet date={date} meal={meal} recents={recents} favourites={favourites} savedMeals={savedMeals} barcodeEnabled={barcodeEnabled} triggerLabel={entries.length ? "Add more" : "Add food"} />
        {entries.length === 0 ? <CopyButton date={date} meal={meal} /> : <SaveMealButton date={date} meal={meal} />}
      </div>
    </section>
  );
}

export { EntryRow };
