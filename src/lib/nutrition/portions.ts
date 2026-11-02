import { z } from "zod";
import type { ServingUnit } from "./types";

/**
 * A named household measure for a food: "scoop", "medium banana", "slice". `amount` is how much ONE of them is, in
 * the food's own basis unit (grams or millilitres), so a food is always stored as a quantity in g/mL and a portion
 * only changes how the amount is entered and shown.
 */
export interface Portion {
  label: string;
  amount: number;
}

export const MAX_PORTIONS = 12;

export const portionSchema = z.object({
  label: z.string().trim().min(1, "Name the portion").max(40),
  amount: z.number().gt(0, "Say how much one weighs").max(10000),
});
export const portionsSchema = z.array(portionSchema).max(MAX_PORTIONS);

/** Portions read back from jsonb: anything malformed is dropped rather than trusted. */
export function parsePortions(json: unknown): Portion[] {
  if (!Array.isArray(json)) return [];
  const out: Portion[] = [];
  for (const p of json) {
    const r = portionSchema.safeParse(p);
    if (r.success && out.length < MAX_PORTIONS) out.push(r.data);
  }
  return out;
}

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 });
const basisLabel = (unit: ServingUnit) => (unit === "mL" ? "mL" : unit === "piece" ? "piece" : "g");

/** "scoop (30 g)": how a portion is offered in a picker. */
export function portionOptionLabel(p: Portion, unit: ServingUnit): string {
  return `${p.label} (${nf.format(p.amount)} ${basisLabel(unit)})`;
}

/** The quantity in basis units for `count` of a portion. Rounded so 1/3 of a scoop does not carry float noise. */
export const portionQuantity = (p: Portion, count: number): number => Math.round(p.amount * count * 100) / 100;

/** "1 scoop (30 g)" or "2 × scoop (60 g)" for an entry measured in a portion; null when it isn't. */
export function portionAmountText(entry: { quantity: number; unit: ServingUnit; portion_label: string | null; portion_count: number | null }): string | null {
  if (!entry.portion_label || !entry.portion_count) return null;
  const count = nf.format(entry.portion_count);
  const lead = entry.portion_count === 1 ? `1 ${entry.portion_label}` : `${count} × ${entry.portion_label}`;
  return `${lead} (${nf.format(entry.quantity)} ${basisLabel(entry.unit)})`;
}

/** Looks a portion up by name on the real food: the browser names it, the server decides what it weighs. */
export function findPortion(portions: Portion[], label: string): Portion | undefined {
  return portions.find((p) => p.label === label);
}

/** The amount of a logged or planned item as people read it: "2 × scoop (60 g)", else "150 g" / "250 mL" / "2 pieces". */
export function amountText(a: { quantity: number; unit: ServingUnit; portionLabel?: string | null; portionCount?: number | null }): string {
  const viaPortion = portionAmountText({ quantity: a.quantity, unit: a.unit, portion_label: a.portionLabel ?? null, portion_count: a.portionCount ?? null });
  if (viaPortion) return viaPortion;
  const n = nf.format(a.quantity);
  return a.unit === "piece" ? `${n} ${a.quantity === 1 ? "piece" : "pieces"}` : `${n} ${a.unit}`;
}

/** Rows from a food form (two parallel lists) to portions. A row with neither name nor weight is simply skipped. */
export function portionsFromRows(labels: string[], amounts: string[]): Portion[] {
  const out: Portion[] = [];
  const n = Math.max(labels.length, amounts.length);
  for (let i = 0; i < n; i++) {
    const label = (labels[i] ?? "").trim();
    const amount = Number((amounts[i] ?? "").trim().replace(",", "."));
    if (label === "" && (amounts[i] ?? "").trim() === "") continue;
    out.push({ label, amount });
  }
  return out;
}

/** Problems with the rows of a food form, as [field, message]; empty when fine. */
export function portionRowProblems(labels: string[], amounts: string[], unit: ServingUnit): [field: "portion_label" | "portion_amount", message: string][] {
  const rows = portionsFromRows(labels, amounts);
  const problems: ReturnType<typeof portionRowProblems> = [];
  if (rows.length > 0 && unit === "piece") problems.push(["portion_label", "Named portions need the serving unit to be grams or millilitres."]);
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.label === "") problems.push(["portion_label", "Give each portion a name, like scoop or slice."]);
    else if (seen.has(r.label.toLowerCase())) problems.push(["portion_label", `“${r.label}” is listed twice.`]);
    seen.add(r.label.toLowerCase());
    if (!(r.amount > 0) || !Number.isFinite(r.amount)) problems.push(["portion_amount", `Say how much one ${r.label || "portion"} weighs.`]);
    else if (r.amount > 10000) problems.push(["portion_amount", "That's more than 10 kg."]);
  }
  return problems.slice(0, 3);
}
