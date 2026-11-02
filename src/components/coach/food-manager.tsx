"use client";

import { CheckCircle2Icon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState } from "@/components/shared/empty-state";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/shared/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createFood, deleteFood, setFoodVerified, updateFood } from "@/lib/actions/foods";
import { idle, type ActionState } from "@/lib/actions/safe-action";
import type { FoodRow } from "@/lib/data/nutrition";
import { PortionFields } from "@/components/nutrition/portion-fields";
import { parsePortions } from "@/lib/nutrition/portions";
import { servingLabel } from "@/lib/nutrition/types";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const UNITS = [
  { value: "g", label: "grams (g)" },
  { value: "mL", label: "millilitres (mL)" },
  { value: "piece", label: "piece / serve" },
];

function FoodForm({ food }: { food?: FoodRow }) {
  // createFood also returns the new id (used by the client's add-food flow); here only the message matters.
  const submit = food ? updateFood : (createFood as unknown as typeof updateFood);
  const [state, action] = useActionState<ActionState, FormData>(submit, idle);
  const d = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Number(v)));
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" noValidate>
      {food ? <input type="hidden" name="id" value={food.id} /> : null}
      <TextField label="Name" name="name" required defaultValue={food?.name} state={state} wrapperClassName="sm:col-span-2" />
      <TextField label="Brand (optional)" name="brand" defaultValue={food?.brand ?? ""} state={state} />
      <TextField label="Barcode (optional)" name="barcode" inputMode="numeric" defaultValue={food?.barcode ?? ""} state={state} hint="6 to 14 digits. Used by barcode scanning." />
      <TextField label="Serving size" name="serving_size" required inputMode="decimal" defaultValue={food ? d(food.serving_size) : "100"} state={state} />
      <SelectField label="Unit" name="serving_unit" defaultValue={food?.serving_unit ?? "g"} options={UNITS} state={state} />
      <PortionFields initial={food ? parsePortions(food.portions) : []} errors={[...(state.status === "error" ? (state.fieldErrors?.portion_label ?? []) : []), ...(state.status === "error" ? (state.fieldErrors?.portion_amount ?? []) : [])]} idPrefix="coach-food-portion" />
      <p className="text-xs text-muted-foreground sm:col-span-2">Nutrition per serving size above:</p>
      <TextField label="Calories (kcal)" name="kcal" required inputMode="decimal" defaultValue={d(food?.kcal)} state={state} />
      <TextField label="Protein (g)" name="protein_g" inputMode="decimal" defaultValue={food ? d(food.protein_g) : "0"} state={state} />
      <TextField label="Carbs (g)" name="carbs_g" inputMode="decimal" defaultValue={food ? d(food.carbs_g) : "0"} state={state} />
      <TextField label="Fat (g)" name="fat_g" inputMode="decimal" defaultValue={food ? d(food.fat_g) : "0"} state={state} />
      <TextField label="Fibre (g, optional)" name="fibre_g" inputMode="decimal" defaultValue={d(food?.fibre_g)} state={state} />
      <TextField label="Sugar (g, optional)" name="sugar_g" inputMode="decimal" defaultValue={d(food?.sugar_g)} state={state} />
      <TextField label="Sodium (mg, optional)" name="sodium_mg" inputMode="decimal" defaultValue={d(food?.sodium_mg)} state={state} />
      <div className="sm:col-span-2">
        <FormMessage state={state} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Saving…">{food ? "Save changes" : "Add food"}</SubmitButton>
      </div>
    </form>
  );
}

function FoodDialog({ food }: { food?: FoodRow }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {food ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${food.name}`}>
            <PencilIcon aria-hidden />
          </Button>
        ) : (
          <Button>
            <PlusIcon aria-hidden /> Add food
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{food ? "Edit food" : "Add a food"}</DialogTitle>
          <DialogDescription>Foods you add are available to all of your clients. Past diary entries keep their original numbers.</DialogDescription>
        </DialogHeader>
        <FoodForm food={food} />
      </DialogContent>
    </Dialog>
  );
}

export function FoodManager({ foods }: { foods: FoodRow[] }) {
  const [query, setQuery] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);
  const needsReview = (f: FoodRow) => f.creatorIsClient && !f.verified;
  const reviewCount = foods.filter(needsReview).length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return foods.filter((f) => (!onlyReview || needsReview(f)) && (!q || f.name.toLowerCase().includes(q) || (f.brand ?? "").toLowerCase().includes(q)));
  }, [foods, query, onlyReview]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your foods" aria-label="Search your foods" className="pl-8" />
        </div>
        <Button variant={onlyReview ? "default" : "outline"} size="sm" aria-pressed={onlyReview} onClick={() => setOnlyReview(!onlyReview)}>
          Needs review{reviewCount > 0 ? ` (${reviewCount})` : ""}
        </Button>
        <div className="ml-auto">
          <FoodDialog />
        </div>
      </div>

      {foods.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No custom foods yet" description="Add the foods your clients eat most. Until a food database is chosen, the built-in foods are placeholder data only." action={<FoodDialog />} />
      ) : rows.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No foods match" description="Try another search." />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Food</TableHead>
                <TableHead>Per serving</TableHead>
                <TableHead className="hidden sm:table-cell">Added by</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>
                    <span className="font-medium">{f.name}</span>{" "}
                    {f.verified ? (
                      <Badge variant="secondary" className="gap-1">
                        <CheckCircle2Icon aria-hidden /> Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline">Unverified</Badge>
                    )}
                    <div className="text-xs text-muted-foreground">
                      {f.brand ? `${f.brand} · ` : ""}
                      {servingLabel(Number(f.serving_size), f.serving_unit)}
                      {f.barcode ? ` · ${f.barcode}` : ""}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {nf.format(Number(f.kcal))} kcal
                    <div className="text-xs text-muted-foreground">
                      P {nf.format(Number(f.protein_g))} · C {nf.format(Number(f.carbs_g))} · F {nf.format(Number(f.fat_g))}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{f.creatorIsClient ? <Badge variant="outline">A client</Badge> : "You"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <ActionButton action={setFoodVerified} fields={{ id: f.id, verified: String(!f.verified) }} variant={f.verified ? "ghost" : "outline"} size="xs">
                        {f.verified ? "Unverify" : "Verify"}
                      </ActionButton>
                      <FoodDialog food={f} />
                      <ActionButton action={deleteFood} fields={{ id: f.id }} variant="ghost" size="xs" confirm={`Delete "${f.name}"? Diary entries that used it keep their numbers.`}>
                        Delete
                      </ActionButton>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
