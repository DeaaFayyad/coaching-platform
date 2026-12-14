"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addFoodEntry, addQuickEntry, addSavedMeal, deleteSavedMeal, getFood, toggleFavourite } from "@/lib/actions/diary";
import { createFood } from "@/lib/actions/foods";
import { idle } from "@/lib/actions/action-state";
import type { QuickPick, SavedMealView } from "@/lib/data/nutrition";
import type { FoodItem } from "@/lib/nutrition/providers/types";
import { MEAL_LABEL, unitLabel, type MealType } from "@/lib/nutrition/types";
import { BarcodeScanner } from "./barcode-scanner";
import { PortionFields } from "./portion-fields";
import { FoodSearch } from "./food-search";
import { QuantityPanel } from "./quantity-panel";
import { useConfirm } from "@/components/shared/confirm";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const key = (p: { provider: string; providerFoodId: string }) => `${p.provider}:${p.providerFoodId}`;

type View = { kind: "tabs" } | { kind: "quantity"; item: FoodItem; initialQuantity?: number };

function QuickPickList({ picks, onQuickAdd, onEdit, pending }: { picks: QuickPick[]; onQuickAdd: (p: QuickPick) => void; onEdit: (p: QuickPick) => void; pending: boolean }) {
  if (picks.length === 0) return null;
  return (
    <ul className="grid gap-2">
      {picks.map((p) => (
        <li key={key(p)} className="flex items-center gap-2">
          <button type="button" onClick={() => onEdit(p)} className="min-h-14 min-w-0 flex-1 rounded-xl border px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block text-xs text-muted-foreground">
              {nf.format(p.quantity)} {unitLabel(p.unit, p.quantity)}
              {p.kcal ? ` · ${nf.format(p.kcal)} kcal` : ""} · tap to change amount
            </span>
          </button>
          <Button type="button" className="h-14 w-14 shrink-0" onClick={() => onQuickAdd(p)} disabled={pending} aria-label={`Add ${p.name} as before`}>
            <PlusIcon className="size-6" aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function QuickAddForm({ onSubmit, pending }: { onSubmit: (v: { name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }) => void; pending: boolean }) {
  const [v, setV] = useState({ name: "", kcal: "", protein: "", carbs: "", fat: "" });
  const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));
  const kcal = num(v.kcal);
  const valid = v.kcal.trim() !== "" && Number.isFinite(kcal) && kcal >= 0 && kcal <= 20000;
  const field = (id: keyof typeof v, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`quick-${id}`}>{label}</Label>
      <Input id={`quick-${id}`} value={v[id]} onChange={(e) => setV({ ...v, [id]: e.target.value })} className="h-12 text-base" {...props} />
    </div>
  );
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ name: v.name.trim(), kcal, protein_g: num(v.protein), carbs_g: num(v.carbs), fat_g: num(v.fat) });
      }}
    >
      <p className="text-sm text-muted-foreground">Know the calories but not the food? Enter what you have. Macros are optional.</p>
      {field("name", "What was it? (optional)", { placeholder: "e.g. Café lunch", maxLength: 120 })}
      {field("kcal", "Calories (kcal)", { inputMode: "decimal", placeholder: "450" })}
      <div className="grid grid-cols-3 gap-2">
        {field("protein", "Protein (g)", { inputMode: "decimal" })}
        {field("carbs", "Carbs (g)", { inputMode: "decimal" })}
        {field("fat", "Fat (g)", { inputMode: "decimal" })}
      </div>
      <Button type="submit" className="h-14 text-base" disabled={!valid || pending}>
        Add
      </Button>
    </form>
  );
}

function CreateFoodForm({ onCreated }: { onCreated: (item: FoodItem) => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const state = await createFood(idle, formData);
      if (state.status !== "success" || !state.data) {
        setError(state.status === "error" ? (Object.values(state.fieldErrors ?? {}).flat()[0] ?? state.message) : "Something went wrong.");
        return;
      }
      const res = await callAction(getFood({ provider: "custom", id: state.data.foodId }));
      if (res?.data) onCreated(res.data);
    });
  }

  const field = (name: string, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`new-food-${name}`}>{label}</Label>
      <Input id={`new-food-${name}`} name={name} className="h-12 text-base" {...props} />
    </div>
  );

  return (
    <form action={submit} className="grid gap-3">
      <p className="text-sm text-muted-foreground">Add a food that isn&apos;t in the list. Your coach will see it and can verify it.</p>
      {field("name", "Name", { required: true, maxLength: 120 })}
      {field("brand", "Brand (optional)", { maxLength: 80 })}
      <div className="grid grid-cols-2 gap-2">
        {field("serving_size", "Serving size", { required: true, inputMode: "decimal", defaultValue: "100" })}
        <div className="grid gap-1.5">
          <Label htmlFor="new-food-unit">Unit</Label>
          <select id="new-food-unit" name="serving_unit" defaultValue="g" className="h-12 rounded-lg border border-input bg-transparent px-2.5 text-base dark:bg-input/30">
            <option value="g">grams (g)</option>
            <option value="mL">millilitres (mL)</option>
            <option value="piece">piece / serve</option>
          </select>
        </div>
      </div>
      <PortionFields idPrefix="new-food-portion" />
      <p className="-mb-1 text-xs text-muted-foreground">Nutrition per serving size above:</p>
      {field("kcal", "Calories (kcal)", { required: true, inputMode: "decimal" })}
      <div className="grid grid-cols-3 gap-2">
        {field("protein_g", "Protein (g)", { inputMode: "decimal", defaultValue: "0" })}
        {field("carbs_g", "Carbs (g)", { inputMode: "decimal", defaultValue: "0" })}
        {field("fat_g", "Fat (g)", { inputMode: "decimal", defaultValue: "0" })}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-14 text-base" disabled={pending}>
        Create food
      </Button>
    </form>
  );
}

export function AddFoodSheet({
  date,
  meal,
  recents,
  favourites,
  savedMeals,
  barcodeEnabled,
  triggerLabel = "Add food",
}: {
  date: string;
  meal: MealType;
  recents: QuickPick[];
  favourites: QuickPick[];
  savedMeals: SavedMealView[];
  barcodeEnabled: boolean;
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ kind: "tabs" });
  const [tab, setTab] = useState("search");
  const [favKeys, setFavKeys] = useState(() => new Set(favourites.map(key)));
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  const mealName = MEAL_LABEL[meal];

  function done(message: string) {
    toast.success(message);
    setOpen(false);
    setView({ kind: "tabs" });
    router.refresh();
  }

  function addFood(item: Pick<FoodItem, "provider" | "providerFoodId">, quantity: number, portion?: { label: string; count: number }) {
    startTransition(async () => {
      const res = await callAction(addFoodEntry({ date, meal, ref: { provider: item.provider as "custom" | "placeholder", id: item.providerFoodId }, quantity, portion }));
      if (res) done(`Added to ${mealName}`);
    });
  }

  function openAmount(ref: { provider: "custom" | "placeholder"; providerFoodId: string }, quantity?: number) {
    startTransition(async () => {
      const res = await callAction(getFood({ provider: ref.provider, id: ref.providerFoodId }));
      if (res?.data) setView({ kind: "quantity", item: res.data, initialQuantity: quantity });
      else if (res) toast.error("That food isn't available any more.");
    });
  }

  function flipFavourite(item: FoodItem) {
    const k = key(item);
    const next = !favKeys.has(k);
    setFavKeys((s) => {
      const copy = new Set(s);
      if (next) copy.add(k);
      else copy.delete(k);
      return copy;
    });
    startTransition(async () => {
      const res = await callAction(toggleFavourite({ ref: { provider: item.provider as "custom" | "placeholder", id: item.providerFoodId }, favourite: next }));
      if (!res) setFavKeys((s) => { const copy = new Set(s); if (next) copy.delete(k); else copy.add(k); return copy; });
    });
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setView({ kind: "tabs" });
      }}
    >
      <SheetTrigger asChild>
        <Button type="button" variant="outline" className="h-11 flex-1">
          <PlusIcon aria-hidden /> {triggerLabel}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="data-[side=bottom]:h-[92dvh] gap-0 overflow-y-auto rounded-t-2xl p-0">
        <SheetHeader className="sticky top-0 z-10 border-b bg-background p-4">
          <SheetTitle>Add to {mealName}</SheetTitle>
          <SheetDescription className="sr-only">Search for a food, pick a recent one, or quick-add calories</SheetDescription>
        </SheetHeader>

        <div className="p-4 pb-10">
          {view.kind === "quantity" ? (
            <QuantityPanel
              item={view.item}
              initialQuantity={view.initialQuantity}
              actionLabel={`Add to ${mealName}`}
              pending={pending}
              onBack={() => setView({ kind: "tabs" })}
              onConfirm={(q, portion) => addFood(view.item, q, portion)}
              favourite={favKeys.has(key(view.item))}
              onToggleFavourite={() => flipFavourite(view.item)}
            />
          ) : (
            <Tabs value={tab} onValueChange={setTab} className="gap-4">
              <TabsList className="group-data-horizontal/tabs:h-auto w-full flex-wrap justify-start gap-1 bg-transparent p-0">
                {[
                  ["search", "Search"],
                  ["recent", "Recent"],
                  ["favourites", "Favourites"],
                  ["meals", "Meals"],
                  ["quick", "Quick add"],
                  ["create", "New food"],
                ].map(([value, label]) => (
                  <TabsTrigger key={value} value={value} className="h-10 rounded-lg border px-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="search" className="grid gap-3">
                <FoodSearch onSelect={(item) => setView({ kind: "quantity", item })} />
                {barcodeEnabled ? <BarcodeScanner onFound={(item) => setView({ kind: "quantity", item })} /> : null}
              </TabsContent>

              <TabsContent value="recent" className="grid gap-3">
                {recents.length === 0 ? <p className="text-sm text-muted-foreground">Foods you log will appear here for one-tap adding.</p> : null}
                <QuickPickList picks={recents} pending={pending} onQuickAdd={(p) => addFood({ provider: p.provider, providerFoodId: p.providerFoodId }, p.quantity)} onEdit={(p) => openAmount(p, p.quantity)} />
              </TabsContent>

              <TabsContent value="favourites" className="grid gap-3">
                {favourites.length === 0 ? <p className="text-sm text-muted-foreground">Tap the star on a food to keep it here.</p> : null}
                <QuickPickList picks={favourites} pending={pending} onQuickAdd={(p) => addFood({ provider: p.provider, providerFoodId: p.providerFoodId }, p.quantity)} onEdit={(p) => openAmount(p, p.quantity)} />
              </TabsContent>

              <TabsContent value="meals" className="grid gap-3">
                {savedMeals.length === 0 ? <p className="text-sm text-muted-foreground">Save a meal from your diary (the &ldquo;Save meal&rdquo; button) to add it again in one tap.</p> : null}
                <ul className="grid gap-2">
                  {savedMeals.map((m) => (
                    <li key={m.id} className="flex items-center gap-2">
                      <div className="min-h-14 min-w-0 flex-1 rounded-xl border px-3 py-2">
                        <p className="truncate font-medium">{m.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {m.items.length} {m.items.length === 1 ? "item" : "items"} · {nf.format(m.kcal)} kcal
                        </p>
                      </div>
                      <Button type="button" variant="ghost" size="icon-lg" aria-label={`Delete saved meal ${m.name}`} onClick={async () => { if (await confirm({ title: `Delete "${m.name}"?`, confirmLabel: "Delete" })) startTransition(async () => { if (await callAction(deleteSavedMeal({ id: m.id }), { success: "Deleted" })) router.refresh(); }); }}>
                        <Trash2Icon aria-hidden />
                      </Button>
                      <Button type="button" className="h-14 w-14 shrink-0" disabled={pending} aria-label={`Add ${m.name}`} onClick={() => startTransition(async () => { const r = await callAction(addSavedMeal({ id: m.id, date, meal })); if (r) done(`Added ${m.name}`); })}>
                        <PlusIcon className="size-6" aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              </TabsContent>

              <TabsContent value="quick">
                <QuickAddForm pending={pending} onSubmit={(v) => startTransition(async () => { const r = await callAction(addQuickEntry({ date, meal, ...v })); if (r) done(`Added to ${mealName}`); })} />
              </TabsContent>

              <TabsContent value="create">
                <CreateFoodForm onCreated={(item) => setView({ kind: "quantity", item })} />
              </TabsContent>
            </Tabs>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
