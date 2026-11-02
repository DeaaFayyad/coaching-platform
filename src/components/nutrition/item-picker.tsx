"use client";

import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RecipeView } from "@/lib/data/nutrition";
import type { FoodItem } from "@/lib/nutrition/providers/types";
import { recipeItem, recipeTotals, storedItemFromFood, type StoredItem } from "@/lib/nutrition/stored-item";
import { FoodSearch } from "./food-search";
import { QuantityPanel } from "./quantity-panel";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });

function RecipeRow({ recipe, onPick }: { recipe: RecipeView; onPick: (item: StoredItem) => void }) {
  const [servings, setServings] = useState("1");
  const n = Number(servings.replace(",", "."));
  const valid = Number.isFinite(n) && n > 0 && n <= 100;
  const perServing = recipeTotals(recipe.items, recipe.servings).perServing;
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{recipe.name}</p>
        <p className="text-xs text-muted-foreground">
          {nf.format(perServing.kcal)} kcal per serving · makes {recipe.servings}
        </p>
      </div>
      <Label htmlFor={`rs-${recipe.id}`} className="sr-only">
        Servings of {recipe.name}
      </Label>
      <Input id={`rs-${recipe.id}`} value={servings} onChange={(e) => setServings(e.target.value)} inputMode="decimal" className="h-10 w-16 text-center" />
      <Button type="button" className="h-10" disabled={!valid} onClick={() => onPick(recipeItem(recipe, n))}>
        Add
      </Button>
    </li>
  );
}

/** Pick a food (search, then an amount) or one of the coach's recipes, for recipe and meal-plan builders. */
export function ItemPicker({ recipes = [], onPick, label = "Add food" }: { recipes?: RecipeView[]; onPick: (item: StoredItem) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [food, setFood] = useState<FoodItem | null>(null);

  const finish = (item: StoredItem) => {
    onPick(item);
    setOpen(false);
    setFood(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setFood(null);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <PlusIcon aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>Nutrients are saved with the item, so later changes to the food won&apos;t alter it.</DialogDescription>
        </DialogHeader>
        {food ? (
          <QuantityPanel item={food} actionLabel="Add" onBack={() => setFood(null)} onConfirm={(q, portion) => finish(storedItemFromFood(food, q, portion))} />
        ) : (
          <Tabs defaultValue="foods" className="gap-4">
            <TabsList>
              <TabsTrigger value="foods">Foods</TabsTrigger>
              {recipes.length > 0 ? <TabsTrigger value="recipes">Recipes</TabsTrigger> : null}
            </TabsList>
            <TabsContent value="foods">
              <FoodSearch onSelect={setFood} />
            </TabsContent>
            {recipes.length > 0 ? (
              <TabsContent value="recipes">
                <ul className="grid gap-2">
                  {recipes.map((r) => (
                    <RecipeRow key={r.id} recipe={r} onPick={finish} />
                  ))}
                </ul>
              </TabsContent>
            ) : null}
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
