"use client";

import { CheckCircle2Icon, CopyPlusIcon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react";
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
import { idle, type ActionState } from "@/lib/actions/action-state";
import type { FoodRow } from "@/lib/data/nutrition";
import type { Tables } from "@/lib/db/types";
import { PortionFields } from "@/components/nutrition/portion-fields";
import { parsePortions, type Portion } from "@/lib/nutrition/portions";
import { tokens } from "@/lib/nutrition/providers/placeholder";
import { servingLabel } from "@/lib/nutrition/types";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const UNITS = [
  { value: "g", label: "grams (g)" },
  { value: "mL", label: "millilitres (mL)" },
  { value: "piece", label: "piece / serve" },
];

/** The numbers of a built-in food, to start a food of your own from. */
export interface FoodTemplate {
  name: string;
  serving_size: number;
  serving_unit: Tables<"foods">["serving_unit"];
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
  sugar_g: number | null;
  portions: Portion[];
}

function FoodForm({ food, template }: { food?: FoodRow; template?: FoodTemplate }) {
  // createFood also returns the new id (used by the client's add-food flow); here only the message matters.
  const submit = food ? updateFood : (createFood as unknown as typeof updateFood);
  const [state, action] = useActionState<ActionState, FormData>(submit, idle);
  const d = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Number(v)));
  // Editing starts from the food; a copy starts from the built-in food's numbers and saves as a new food of your own.
  const base = food ?? (template ? ({ ...template, brand: null, barcode: null, sodium_mg: null } as unknown as FoodRow) : undefined);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" noValidate>
      {food ? <input type="hidden" name="id" value={food.id} /> : null}
      <TextField label="Name" name="name" required defaultValue={base?.name} state={state} wrapperClassName="sm:col-span-2" />
      <TextField label="Brand (optional)" name="brand" defaultValue={base?.brand ?? ""} state={state} />
      <TextField label="Barcode (optional)" name="barcode" inputMode="numeric" defaultValue={base?.barcode ?? ""} state={state} hint="6 to 14 digits. Used by barcode scanning." />
      <TextField label="Serving size" name="serving_size" required inputMode="decimal" defaultValue={base ? d(base.serving_size) : "100"} state={state} />
      <SelectField label="Unit" name="serving_unit" defaultValue={base?.serving_unit ?? "g"} options={UNITS} state={state} />
      <PortionFields initial={base ? parsePortions(base.portions) : []} errors={[...(state.status === "error" ? (state.fieldErrors?.portion_label ?? []) : []), ...(state.status === "error" ? (state.fieldErrors?.portion_amount ?? []) : [])]} idPrefix="coach-food-portion" />
      <p className="text-xs text-muted-foreground sm:col-span-2">Nutrition per serving size above:</p>
      <TextField label="Calories (kcal)" name="kcal" required inputMode="decimal" defaultValue={d(base?.kcal)} state={state} />
      <TextField label="Protein (g)" name="protein_g" inputMode="decimal" defaultValue={base ? d(base.protein_g) : "0"} state={state} />
      <TextField label="Carbs (g)" name="carbs_g" inputMode="decimal" defaultValue={base ? d(base.carbs_g) : "0"} state={state} />
      <TextField label="Fat (g)" name="fat_g" inputMode="decimal" defaultValue={base ? d(base.fat_g) : "0"} state={state} />
      <TextField label="Fibre (g, optional)" name="fibre_g" inputMode="decimal" defaultValue={d(base?.fibre_g)} state={state} />
      <TextField label="Sugar (g, optional)" name="sugar_g" inputMode="decimal" defaultValue={d(base?.sugar_g)} state={state} />
      <TextField label="Sodium (mg, optional)" name="sodium_mg" inputMode="decimal" defaultValue={d(base?.sodium_mg)} state={state} />
      <div className="sm:col-span-2">
        <FormMessage state={state} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Saving…">{food ? "Save changes" : "Add food"}</SubmitButton>
      </div>
    </form>
  );
}

function FoodDialog({ food, template }: { food?: FoodRow; template?: FoodTemplate }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {food ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${food.name}`}>
            <PencilIcon aria-hidden />
          </Button>
        ) : template ? (
          <Button variant="outline" size="xs" aria-label={`Make my own copy of ${template.name}`}>
            <CopyPlusIcon aria-hidden /> Make my own
          </Button>
        ) : (
          <Button>
            <PlusIcon aria-hidden /> Add food
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{food ? "Edit food" : template ? "Make your own copy" : "Add a food"}</DialogTitle>
          <DialogDescription>
            {template ? "Built-in foods are approximate demo values. Check the numbers against the label, then save it as one of your own foods." : "Foods you add are available to all of your clients. Past diary entries keep their original numbers."}
          </DialogDescription>
        </DialogHeader>
        <FoodForm food={food} template={template} />
      </DialogContent>
    </Dialog>
  );
}

/** A built-in (placeholder) food, as the list shows it. */
export interface BuiltInFood extends FoodTemplate {
  id: string;
}

type Filter = "all" | "mine" | "builtin" | "review";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "mine", label: "Mine" },
  { key: "builtin", label: "Built-in" },
  { key: "review", label: "Needs review" },
];

type Row = { kind: "custom"; food: FoodRow } | { kind: "builtin"; food: BuiltInFood };
const nameOf = (r: Row) => r.food.name;
const brandOf = (r: Row) => (r.kind === "custom" ? (r.food.brand ?? "") : "");

export function FoodManager({ foods, builtIn }: { foods: FoodRow[]; builtIn: BuiltInFood[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const needsReview = (f: FoodRow) => f.creatorIsClient && !f.verified;
  const counts: Record<Filter, number> = { all: foods.length + builtIn.length, mine: foods.filter((f) => !f.creatorIsClient).length, builtin: builtIn.length, review: foods.filter(needsReview).length };

  const rows = useMemo(() => {
    const all: Row[] = [...foods.map((food) => ({ kind: "custom" as const, food })), ...builtIn.map((food) => ({ kind: "builtin" as const, food }))];
    const wanted = tokens(query);
    return all.filter((r) => {
      if (filter === "mine" && !(r.kind === "custom" && !r.food.creatorIsClient)) return false;
      if (filter === "builtin" && r.kind !== "builtin") return false;
      if (filter === "review" && !(r.kind === "custom" && needsReview(r.food))) return false;
      if (wanted.length === 0) return true;
      const hay = tokens(`${nameOf(r)} ${brandOf(r)}`).join(" ");
      return wanted.every((t) => hay.includes(t));
    });
  }, [foods, builtIn, query, filter]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all foods" aria-label="Search all foods" className="pl-8" />
        </div>
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Button key={f.key} variant={filter === f.key ? "default" : "outline"} size="sm" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label} ({counts[f.key]})
            </Button>
          ))}
        </div>
        <div className="ml-auto">
          <FoodDialog />
        </div>
      </div>

      {foods.length === 0 && filter !== "builtin" && query.trim() === "" && filter !== "all" ? (
        <EmptyState icon={SearchIcon} title="No custom foods yet" description="Add the foods your clients eat most. Until a food database is chosen, the built-in foods are placeholder data only." action={<FoodDialog />} />
      ) : rows.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No foods match" description="Try another search, or a different filter." />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Food</TableHead>
                <TableHead>Per serving</TableHead>
                <TableHead className="hidden sm:table-cell">Source</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) =>
                r.kind === "builtin" ? (
                  <TableRow key={`builtin-${r.food.id}`}>
                    <TableCell>
                      <span className="font-medium">{r.food.name}</span> <Badge variant="outline">Placeholder</Badge>
                      <div className="text-xs text-muted-foreground">
                        {servingLabel(r.food.serving_size, r.food.serving_unit)}
                        {r.food.portions.length > 0 ? ` · ${r.food.portions.map((p) => p.label).join(", ")}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm tabular-nums">
                      {nf.format(r.food.kcal)} kcal
                      <div className="text-xs text-muted-foreground">
                        P {nf.format(r.food.protein_g)} · C {nf.format(r.food.carbs_g)} · F {nf.format(r.food.fat_g)}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Badge variant="secondary">Built-in</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <FoodDialog template={r.food} />
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={r.food.id}>
                    <TableCell>
                      <span className="font-medium">{r.food.name}</span>{" "}
                      {r.food.verified ? (
                        <Badge variant="secondary" className="gap-1">
                          <CheckCircle2Icon aria-hidden /> Verified
                        </Badge>
                      ) : (
                        <Badge variant="outline">Unverified</Badge>
                      )}
                      <div className="text-xs text-muted-foreground">
                        {r.food.brand ? `${r.food.brand} · ` : ""}
                        {servingLabel(Number(r.food.serving_size), r.food.serving_unit)}
                        {r.food.barcode ? ` · ${r.food.barcode}` : ""}
                        {parsePortions(r.food.portions).length > 0 ? ` · ${parsePortions(r.food.portions).map((p) => p.label).join(", ")}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm tabular-nums">
                      {nf.format(Number(r.food.kcal))} kcal
                      <div className="text-xs text-muted-foreground">
                        P {nf.format(Number(r.food.protein_g))} · C {nf.format(Number(r.food.carbs_g))} · F {nf.format(Number(r.food.fat_g))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{r.food.creatorIsClient ? <Badge variant="outline">A client</Badge> : <Badge variant="secondary">Mine</Badge>}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <ActionButton action={setFoodVerified} fields={{ id: r.food.id, verified: String(!r.food.verified) }} variant={r.food.verified ? "ghost" : "outline"} size="xs">
                          {r.food.verified ? "Unverify" : "Verify"}
                        </ActionButton>
                        <FoodDialog food={r.food} />
                        <ActionButton action={deleteFood} fields={{ id: r.food.id }} variant="ghost" size="xs" confirm={{ title: `Delete "${r.food.name}"?`, description: "Diary entries that used it keep their numbers.", confirmLabel: "Delete" }}>
                          Delete
                        </ActionButton>
                      </div>
                    </TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
