"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/shared/form-fields";
import { deleteMyAccount } from "@/lib/actions/account";
import { idle, type ActionState } from "@/lib/actions/action-state";

export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteMyAccount, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField
        label={`Type ${email} to confirm`}
        name="confirm_email"
        type="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        state={state}
        hint="This can't be undone."
      />
      <FormMessage state={state} />
      <div>
        <SubmitButton variant="destructive" pendingLabel="Deleting…">
          Permanently delete my account
        </SubmitButton>
      </div>
    </form>
  );
}
