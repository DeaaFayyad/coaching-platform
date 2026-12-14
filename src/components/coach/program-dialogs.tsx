"use client";

import { PlusIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { assignProgram, createProgram, type AssignResult } from "@/lib/actions/programs";

export function NewProgramDialog({ label = "New program" }: { label?: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New program template</DialogTitle>
          <DialogDescription>Build it once, then assign it to as many clients as you like.</DialogDescription>
        </DialogHeader>
        <NewProgramForm />
      </DialogContent>
    </Dialog>
  );
}

function NewProgramForm() {
  const [state, action] = useActionState<ActionState, FormData>(createProgram, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Program name" name="name" required placeholder="e.g. 4-day upper/lower hypertrophy" state={state} />
      <TextAreaField label="Description (optional)" name="description" rows={3} state={state} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Creating…">Create and open builder</SubmitButton>
    </form>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function AssignForm({
  programId,
  clientId,
  templates,
  clients,
  defaultStart,
}: {
  programId?: string;
  clientId?: string;
  templates?: { id: string; name: string }[];
  clients?: { id: string; full_name: string }[];
  defaultStart: string;
}) {
  const [state, action] = useActionState<ActionState<AssignResult>, FormData>(assignProgram, idle);

  if (state.status === "success") {
    return (
      <div className="grid gap-3">
        <FormMessage state={state} />
        <Button asChild variant="outline">
          <Link href="/coach/programs">Done</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4" noValidate>
      {programId ? (
        <input type="hidden" name="program_id" value={programId} />
      ) : (
        <SelectField
          label="Template"
          name="program_id"
          state={state}
          options={[{ value: "", label: "Choose a template…" }, ...(templates ?? []).map((t) => ({ value: t.id, label: t.name }))]}
          required
        />
      )}
      {clientId ? (
        <input type="hidden" name="client_id" value={clientId} />
      ) : (
        <SelectField
          label="Client"
          name="client_id"
          state={state}
          options={[{ value: "", label: "Choose a client…" }, ...(clients ?? []).map((c) => ({ value: c.id, label: c.full_name }))]}
          required
        />
      )}
      <TextField label="Start date" name="start_date" type="date" defaultValue={defaultStart} required state={state} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Training days (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((name, i) => (
            <label key={name} className="flex min-w-14 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
              <input type="checkbox" name="weekdays" value={i} className="sr-only" />
              {name}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Tick one weekday per training day, in order, and each day is scheduled for its weekday. Leave blank for a flexible program the client can do in any order.
        </p>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Assigning…">Assign program</SubmitButton>
      <p className="text-xs text-muted-foreground">If this client already has a program, it will be marked complete and replaced.</p>
    </form>
  );
}

export function AssignProgramDialog({
  programId,
  programName,
  clients,
  defaultStart,
}: {
  programId: string;
  programName: string;
  clients: { id: string; full_name: string }[];
  defaultStart: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <SendIcon aria-hidden /> Assign
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign &ldquo;{programName}&rdquo;</DialogTitle>
          <DialogDescription>The client gets their own copy. Editing the template later won&apos;t change it.</DialogDescription>
        </DialogHeader>
        {clients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a client first, then you can assign programs to them.</p>
        ) : (
          <AssignForm programId={programId} clients={clients} defaultStart={defaultStart} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** From a client's page: pick one of your templates to assign to this client. */
export function AssignToClientDialog({
  clientId,
  clientName,
  templates,
  defaultStart,
  hasActive,
}: {
  clientId: string;
  clientName: string;
  templates: { id: string; name: string }[];
  defaultStart: string;
  hasActive: boolean;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant={hasActive ? "outline" : "default"}>
          <SendIcon aria-hidden /> {hasActive ? "Assign a different program" : "Assign a program"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign a program to {clientName}</DialogTitle>
          <DialogDescription>They get their own copy of the template you choose.</DialogDescription>
        </DialogHeader>
        {templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You don&apos;t have any templates yet.{" "}
            <Link href="/coach/programs" className="underline underline-offset-4">
              Create one on the Programs page
            </Link>
            .
          </p>
        ) : (
          <AssignForm clientId={clientId} templates={templates} defaultStart={defaultStart} />
        )}
      </DialogContent>
    </Dialog>
  );
}
