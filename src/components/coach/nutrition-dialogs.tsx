"use client";

import { PlusIcon, SendIcon } from "lucide-react";
import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { assignPlan, createPlan, createRecipe } from "@/lib/actions/meal-plans";
import { idle, type ActionState } from "@/lib/actions/action-state";

function NameForm({ action, label, placeholder }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; label: string; placeholder: string }) {
  const [state, run] = useActionState<ActionState, FormData>(action, idle);
  return (
    <form action={run} className="grid gap-4" noValidate>
      <TextField label="Name" name="name" required placeholder={placeholder} state={state} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Creating…">{label}</SubmitButton>
    </form>
  );
}

export function NewRecipeDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden /> New recipe
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New recipe</DialogTitle>
          <DialogDescription>Add ingredients next. Calories and macros are worked out for you.</DialogDescription>
        </DialogHeader>
        <NameForm action={createRecipe} label="Create and open" placeholder="e.g. Overnight oats" />
      </DialogContent>
    </Dialog>
  );
}

export function NewPlanDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden /> New meal plan
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New meal plan</DialogTitle>
          <DialogDescription>Starts with a training day and a rest day. Assign it to a client when it&apos;s ready.</DialogDescription>
        </DialogHeader>
        <NameForm action={createPlan} label="Create and open" placeholder="e.g. 2,400 kcal fat loss" />
      </DialogContent>
    </Dialog>
  );
}

export function AssignPlanDialog({ planId, planName, clients }: { planId: string; planName: string; clients: { id: string; full_name: string }[] }) {
  const [state, action] = useActionState<ActionState, FormData>(assignPlan, idle);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <SendIcon aria-hidden /> Assign
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign &ldquo;{planName}&rdquo;</DialogTitle>
          <DialogDescription>The client gets their own copy. If they already have a plan it will be marked complete.</DialogDescription>
        </DialogHeader>
        {clients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a client first.</p>
        ) : (
          <form action={action} className="grid gap-4" noValidate>
            <input type="hidden" name="plan_id" value={planId} />
            <SelectField label="Client" name="client_id" state={state} required options={[{ value: "", label: "Choose a client…" }, ...clients.map((c) => ({ value: c.id, label: c.full_name }))]} />
            <FormMessage state={state} />
            <SubmitButton pendingLabel="Assigning…">Assign plan</SubmitButton>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
