"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/shared/form-fields";
import { setTargets } from "@/lib/actions/nutrition-review";
import { idle, type ActionState } from "@/lib/actions/action-state";
import type { TargetRow } from "@/lib/nutrition/day-type";

/** Training-day and rest-day calorie and macro targets. Saving adds a row from the chosen date; history is kept. */
export function TargetsForm({ clientId, today, training, rest }: { clientId: string; today: string; training: TargetRow | null; rest: TargetRow | null }) {
  const [state, action] = useActionState<ActionState, FormData>(setTargets, idle);
  const v = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  const block = (prefix: "training" | "rest", label: string, t: TargetRow | null) => (
    <fieldset className="grid gap-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Calories" name={`${prefix}_kcal`} inputMode="decimal" required defaultValue={v(t?.kcal)} state={state} />
        <TextField label="Protein (g)" name={`${prefix}_protein_g`} inputMode="decimal" required defaultValue={v(t?.proteinG)} state={state} />
        <TextField label="Carbs (g)" name={`${prefix}_carbs_g`} inputMode="decimal" required defaultValue={v(t?.carbsG)} state={state} />
        <TextField label="Fat (g)" name={`${prefix}_fat_g`} inputMode="decimal" required defaultValue={v(t?.fatG)} state={state} />
      </div>
    </fieldset>
  );
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="client_id" value={clientId} />
      <div className="grid gap-4 md:grid-cols-2">
        {block("training", "Training days", training)}
        {block("rest", "Rest days", rest)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Applies from" name="effective_from" type="date" required defaultValue={today} state={state} hint="Earlier weeks keep the targets that applied then." />
        <TextField label="Fibre target (g, optional)" name="fibre_g" inputMode="decimal" defaultValue={v(training?.fibreG)} state={state} />
        <TextField label="Water target (mL, optional)" name="water_ml" inputMode="decimal" defaultValue={v(training?.waterMl)} state={state} />
      </div>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save targets</SubmitButton>
      </div>
    </form>
  );
}
