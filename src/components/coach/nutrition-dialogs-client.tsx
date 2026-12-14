"use client";

import { SendIcon } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { assignPlan } from "@/lib/actions/meal-plans";
import { idle, type ActionState } from "@/lib/actions/action-state";

/** From a client's page: choose one of your meal-plan templates for this client. */
export function AssignClientPlanDialog({ clientId, clientName, templates, hasActive }: { clientId: string; clientName: string; templates: { id: string; name: string }[]; hasActive: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(assignPlan, idle);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant={hasActive ? "outline" : "default"}>
          <SendIcon aria-hidden /> {hasActive ? "Assign a different plan" : "Assign a meal plan"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meal plan for {clientName}</DialogTitle>
          <DialogDescription>They get their own copy of the template you choose.</DialogDescription>
        </DialogHeader>
        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You don&apos;t have any meal plan templates yet.{" "}
            <Link href="/coach/nutrition/plans" className="underline underline-offset-4">
              Create one first
            </Link>
            .
          </p>
        ) : (
          <form action={action} className="grid gap-4" noValidate>
            <input type="hidden" name="client_id" value={clientId} />
            <SelectField label="Template" name="plan_id" state={state} required options={[{ value: "", label: "Choose a template…" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]} />
            <FormMessage state={state} />
            <SubmitButton pendingLabel="Assigning…">Assign plan</SubmitButton>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
