"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormMessage, SelectField, SubmitButton } from "@/components/shared/form-fields";
import { setCheckInSchedule } from "@/lib/actions/checkins";
import { idle } from "@/lib/actions/action-state";
import { WEEKDAY_NAMES } from "@/lib/format/au";

interface Props {
  clientId: string;
  weekday: number;
  formId: string | null;
  active: boolean;
  forms: { id: string; name: string; is_default: boolean }[];
}

export function CheckInScheduleForm({ clientId, weekday, formId, active, forms }: Props) {
  const [state, action] = useActionState(setCheckInSchedule, idle);
  useEffect(() => {
    if (state.status === "success" && state.message) toast.success(state.message);
  }, [state]);

  return (
    <form action={action} className="grid gap-4 sm:max-w-md">
      <input type="hidden" name="client_id" value={clientId} />
      <SelectField label="Check-in day" name="weekday" state={state} defaultValue={String(weekday)} options={WEEKDAY_NAMES.map((n, i) => ({ value: String(i), label: n }))} />
      <SelectField
        label="Form"
        name="form_id"
        state={state}
        defaultValue={formId ?? ""}
        options={[{ value: "", label: forms.length === 0 ? "Standard weekly check-in" : "Default form" }, ...forms.map((f) => ({ value: f.id, label: f.is_default ? `${f.name} (default)` : f.name }))]}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={active} className="size-4" /> Send automatically every week
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Saving…" className="justify-self-start">
        Save schedule
      </SubmitButton>
    </form>
  );
}
