"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/shared/form-fields";
import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addClient, type AddClientResult } from "@/lib/actions/invites";
import { idle, type ActionState } from "@/lib/actions/safe-action";
import { GOAL_LABEL } from "./client-badges";

const GOAL_OPTIONS = Object.entries(GOAL_LABEL).map(([value, label]) => ({ value, label }));

export function InviteLink({ url, emailSent }: { url: string; emailSent: boolean }) {
  return (
    <div className="grid gap-3 rounded-lg bg-muted p-3">
      <p className="text-sm">
        {emailSent ? "We've emailed the invite. You can also share this link yourself:" : "Email isn't set up, so share this link with your client yourself:"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={url} aria-label="Invite link" className="min-w-0 flex-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <CopyButton value={url} />
      </div>
      <p className="text-xs text-muted-foreground">Single use, expires in 14 days.</p>
    </div>
  );
}

function AddClientForm() {
  const [state, action] = useActionState<ActionState<AddClientResult>, FormData>(addClient, idle);

  if (state.status === "success" && state.data) {
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        <InviteLink url={state.data.inviteUrl} emailSent={state.data.emailSent} />
        <Button asChild>
          <Link href={`/coach/clients/${state.data.clientId}`}>Open client</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" name="full_name" autoComplete="off" required state={state} wrapperClassName="sm:col-span-2" />
        <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="off" required state={state} wrapperClassName="sm:col-span-2" hint="We'll send their invite here." />
        <SelectField label="Goal" name="goal_type" state={state} defaultValue="maintain" options={GOAL_OPTIONS} />
        <TextField label="Start date" name="start_date" type="date" state={state} />
        <TextField label="Goal in their words (optional)" name="goal_text" state={state} wrapperClassName="sm:col-span-2" placeholder="e.g. Lose 8 kg for a wedding in March" />
        <TextField label="Tags (optional)" name="tags" state={state} wrapperClassName="sm:col-span-2" hint="Separate with commas. Only you see tags." />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Adding…">Add client and send invite</SubmitButton>
    </form>
  );
}

export function AddClientDialog({ label = "Add client" }: { label?: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a client</DialogTitle>
          <DialogDescription>They&apos;ll get an email invitation to set up their account.</DialogDescription>
        </DialogHeader>
        <AddClientForm />
      </DialogContent>
    </Dialog>
  );
}
