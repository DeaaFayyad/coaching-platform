"use client";

import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/shared/form-fields";
import { createHabit } from "@/lib/actions/habits";
import { idle, type ActionState } from "@/lib/actions/action-state";

const KINDS = [
  { value: "steps", label: "Steps (target per day)" },
  { value: "sleep_hours", label: "Sleep (hours per night)" },
  { value: "custom_check", label: "Tick-box habit" },
  { value: "custom_count", label: "Count habit (e.g. glasses of veg)" },
];

/** Add a habit for a client (coach) or for yourself (client). Defaults: 10,000 steps, 8 hours of sleep. */
export function NewHabitForm({ clientId }: { clientId?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(createHabit, idle);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" noValidate>
      {clientId ? <input type="hidden" name="client_id" value={clientId} /> : null}
      <SelectField label="Type" name="kind" defaultValue="steps" options={KINDS} state={state} />
      <TextField label="Name" name="name" required placeholder="e.g. Daily steps" state={state} />
      <TextField label="Target (optional)" name="target" inputMode="decimal" placeholder="Uses a sensible default" state={state} hint="Leave blank for 10,000 steps or 8 hours." />
      <TextField label="Unit (optional)" name="unit" placeholder="steps, h, serves…" state={state} />
      <div className="sm:col-span-2">
        <FormMessage state={state} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Adding…">Add habit</SubmitButton>
      </div>
    </form>
  );
}
