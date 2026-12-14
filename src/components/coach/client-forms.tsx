"use client";

import { useActionState } from "react";
import { FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { updateClient, updateClientPrivate } from "@/lib/actions/clients";
import { createInviteLink, resendInvite, revokeInvite, type AddClientResult } from "@/lib/actions/invites";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { formatDMY } from "@/lib/format/au";
import type { Enums } from "@/lib/db/types";
import { GOAL_LABEL } from "./client-badges";
import { InviteLink } from "./add-client-dialog";

const GOAL_OPTIONS = Object.entries(GOAL_LABEL).map(([value, label]) => ({ value, label }));
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

export function ClientProfileForm(props: {
  id: string;
  fullName: string;
  goalText: string | null;
  goalType: Enums<"goal_type">;
  startDate: string;
  status: Enums<"client_status">;
  heightCm: number | null;
}) {
  const [state, action] = useActionState<ActionState, FormData>(updateClient, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="id" value={props.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" name="full_name" required defaultValue={props.fullName} state={state} wrapperClassName="sm:col-span-2" />
        <SelectField label="Status" name="status" defaultValue={props.status} options={STATUS_OPTIONS} state={state} />
        <TextField label="Start date" name="start_date" type="date" required defaultValue={props.startDate} state={state} />
        <SelectField label="Goal" name="goal_type" defaultValue={props.goalType} options={GOAL_OPTIONS} state={state} />
        <TextField label="Height (cm)" name="height_cm" type="number" inputMode="decimal" step="0.1" min={80} max={250} defaultValue={props.heightCm ?? ""} state={state} />
        <TextField label="Goal in their words" name="goal_text" defaultValue={props.goalText ?? ""} state={state} wrapperClassName="sm:col-span-2" />
      </div>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
      </div>
    </form>
  );
}

export function ClientPrivateForm(props: { clientId: string; notes: string; tags: string[]; renewalDate: string | null; aiExcluded: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(updateClientPrivate, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="client_id" value={props.clientId} />
      <TextAreaField label="Private notes" name="notes" rows={8} defaultValue={props.notes} state={state} hint="Only you can see these. Your client never does." />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Tags" name="tags" defaultValue={props.tags.join(", ")} state={state} hint="Separate with commas." />
        <TextField label="Renewal date" name="renewal_date" type="date" defaultValue={props.renewalDate ?? ""} state={state} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="ai_excluded" defaultChecked={props.aiExcluded} className="mt-0.5 size-4" />
        <span>
          Don&apos;t use AI for this client
          <span className="block text-xs text-muted-foreground">No summaries, drafts, digests or answers will be generated from their data, and they won&apos;t appear in Ask. Videos are still captioned and transcribed, for accessibility.</span>
        </span>
      </label>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save notes</SubmitButton>
      </div>
    </form>
  );
}

export interface LastInvite {
  createdAt: string;
  delivery: "sent" | "not_configured" | "failed" | "link_only" | null;
  message: string;
}

export function InvitePanel({ clientId, state: inviteState, last }: { clientId: string; state: "pending" | "expired" | "revoked" | null; last: LastInvite | null }) {
  const [resendState, resendAction] = useActionState<ActionState<AddClientResult>, FormData>(resendInvite, idle);
  const [linkState, linkAction] = useActionState<ActionState<AddClientResult>, FormData>(createInviteLink, idle);
  const [revokeState, revokeAction] = useActionState<ActionState, FormData>(revokeInvite, idle);
  // Whichever was done last is what is on screen: the link in it is the only working one.
  const fresh = linkState.status === "success" ? linkState.data : resendState.status === "success" ? resendState.data : undefined;

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {inviteState === "pending"
          ? "An invitation is waiting. The link itself can't be shown again, so make a new one if you need to copy it (that cancels the old link)."
          : inviteState === "expired"
            ? "The last invitation expired. Send a new one."
            : inviteState === "revoked"
              ? "The last invitation was revoked. Send a new one if you'd like them to join."
              : "No invitation has been sent yet."}
      </p>
      {last && !fresh ? (
        <p className="rounded-lg border p-3 text-sm" role="status">
          <span className="font-medium">Last invite, {formatDMY(last.createdAt.slice(0, 10))}: </span>
          {last.message || "no delivery details were recorded."}
        </p>
      ) : null}
      {fresh ? <InviteLink url={fresh.inviteUrl} message={fresh.deliveryMessage} /> : null}
      <FormMessage state={fresh ? undefined : resendState} />
      <FormMessage state={fresh ? undefined : linkState} />
      <FormMessage state={revokeState} />
      <div className="flex flex-wrap gap-2">
        <form action={linkAction}>
          <input type="hidden" name="client_id" value={clientId} />
          <SubmitButton pendingLabel="Making a link…">Copy a new invite link</SubmitButton>
        </form>
        <form action={resendAction}>
          <input type="hidden" name="client_id" value={clientId} />
          <SubmitButton variant="outline" pendingLabel="Sending…">{inviteState === "pending" ? "Resend invite email" : "Email a new invite"}</SubmitButton>
        </form>
        {inviteState === "pending" ? (
          <form action={revokeAction}>
            <input type="hidden" name="client_id" value={clientId} />
            <Button type="submit" variant="outline">
              Revoke invite
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
