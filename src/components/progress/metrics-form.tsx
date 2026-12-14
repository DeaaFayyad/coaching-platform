"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/shared/form-fields";
import { logMetrics } from "@/lib/actions/progress";
import { idle, type ActionState } from "@/lib/actions/action-state";

export function MetricsForm({ today }: { today: string }) {
  const [state, action] = useActionState<ActionState, FormData>(logMetrics, idle);
  const num = { type: "text", inputMode: "decimal" as const, className: "h-12 text-base" };
  return (
    <form action={action} className="grid gap-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Date" name="measured_on" type="date" defaultValue={today} max={today} required state={state} className="h-12 text-base" />
        <TextField label="Weight (kg)" name="weight_kg" placeholder="82.4" state={state} {...num} />
      </div>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer text-sm font-medium">Measurements (optional)</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <TextField label="Body fat (%)" name="body_fat_pct" state={state} {...num} />
          <TextField label="Waist (cm)" name="waist_cm" state={state} {...num} />
          <TextField label="Hips (cm)" name="hips_cm" state={state} {...num} />
          <TextField label="Chest (cm)" name="chest_cm" state={state} {...num} />
          <TextField label="Arm (cm)" name="arm_cm" state={state} {...num} />
          <TextField label="Thigh (cm)" name="thigh_cm" state={state} {...num} />
        </div>
      </details>
      <FormMessage state={state} />
      <SubmitButton className="h-12 text-base" pendingLabel="Saving…">
        Save
      </SubmitButton>
    </form>
  );
}
