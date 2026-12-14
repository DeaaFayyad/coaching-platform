"use client";

import { AlertTriangleIcon, FlagIcon, PencilIcon } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/shared/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { coachEditEntry, flagEntry } from "@/lib/actions/nutrition-review";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { entryChecks, type DiaryEntry } from "@/lib/nutrition/entries";
import { amountText } from "@/lib/nutrition/portions";
import { unitLabel } from "@/lib/nutrition/types";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

function FlagForm({ entry, onDone }: { entry: DiaryEntry; onDone: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(flagEntry, idle);
  useEffect(() => {
    if (state.status === "success") onDone();
  }, [state, onDone]);
  return (
    <form action={action} className="grid gap-3" noValidate>
      <input type="hidden" name="id" value={entry.id} />
      <input type="hidden" name="flagged" value="true" />
      <TextField label="Note for your client (optional)" name="reason" defaultValue={entry.flagReason ?? ""} placeholder="e.g. Is this 100 g or 1,000 g?" state={state} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Flagging…">Flag entry</SubmitButton>
    </form>
  );
}

function EditForm({ entry, onDone }: { entry: DiaryEntry; onDone: () => void }) {
  const [state, action] = useActionState<ActionState, FormData>(coachEditEntry, idle);
  useEffect(() => {
    if (state.status === "success") onDone();
  }, [state, onDone]);
  const n = entry.nutrients;
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" noValidate>
      <input type="hidden" name="id" value={entry.id} />
      <TextField label="Name" name="name" required defaultValue={entry.name} state={state} wrapperClassName="sm:col-span-2" />
      <TextField label={`Amount (${unitLabel(entry.unit, 2)})`} name="quantity" inputMode="decimal" required defaultValue={String(entry.quantity)} state={state} />
      <TextField label="Calories" name="kcal" inputMode="decimal" required defaultValue={String(n.kcal)} state={state} />
      <TextField label="Protein (g)" name="protein_g" inputMode="decimal" required defaultValue={String(n.proteinG)} state={state} />
      <TextField label="Carbs (g)" name="carbs_g" inputMode="decimal" required defaultValue={String(n.carbsG)} state={state} />
      <TextField label="Fat (g)" name="fat_g" inputMode="decimal" required defaultValue={String(n.fatG)} state={state} />
      <p className="text-xs text-muted-foreground sm:col-span-2">Your client&apos;s original numbers are kept, and they&apos;ll see this marked as corrected by you.</p>
      <div className="sm:col-span-2">
        <FormMessage state={state} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Saving…">Save correction</SubmitButton>
      </div>
    </form>
  );
}

function Unflag({ entry }: { entry: DiaryEntry }) {
  const [, action, pending] = useActionState<ActionState, FormData>(flagEntry, idle);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={entry.id} />
      <input type="hidden" name="flagged" value="false" />
      <Button type="submit" variant="ghost" size="xs" disabled={pending}>
        Remove flag
      </Button>
    </form>
  );
}

/** One diary entry as the coach sees it: automatic checks, the original values if corrected, and flag/edit actions. */
export function ReviewEntryRow({ entry }: { entry: DiaryEntry }) {
  const [mode, setMode] = useState<"flag" | "edit" | null>(null);
  const checks = entryChecks(entry);
  const n = entry.nutrients;
  const original = entry.originalValues as { kcal?: number; quantity?: number } | null;

  return (
    <li className="grid gap-1.5 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {entry.name} <span className="font-normal text-muted-foreground">· {entry.meal}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {entry.isQuickAdd ? "Quick add" : amountText(entry)} · {nf.format(n.kcal)} kcal · P {nf1.format(n.proteinG)} · C {nf1.format(n.carbsG)} · F {nf1.format(n.fatG)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {entry.flagged ? <Unflag entry={entry} /> : null}
          <Button type="button" variant="outline" size="xs" onClick={() => setMode("flag")}>
            <FlagIcon aria-hidden /> {entry.flagged ? "Change note" : "Flag"}
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={() => setMode("edit")}>
            <PencilIcon aria-hidden /> Correct
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {entry.flagged ? <Badge variant="secondary"><FlagIcon aria-hidden /> Flagged{entry.flagReason ? `: ${entry.flagReason}` : ""}</Badge> : null}
        {checks.energy.status === "mismatch" ? (
          <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-300">
            <AlertTriangleIcon aria-hidden /> Calories don&apos;t match macros (macros say about {nf.format(checks.energy.expectedKcal)} kcal)
          </Badge>
        ) : null}
        {checks.outlier.isOutlier ? (
          <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-300">
            <AlertTriangleIcon aria-hidden /> Unusually large entry
          </Badge>
        ) : null}
        {entry.coachEdited ? <Badge variant="outline">Corrected{original?.kcal !== undefined ? ` (was ${nf.format(original.kcal)} kcal)` : ""}</Badge> : null}
      </div>

      <Dialog open={mode !== null} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{mode === "flag" ? "Flag this entry" : "Correct this entry"}</DialogTitle>
            <DialogDescription>{entry.name}</DialogDescription>
          </DialogHeader>
          {mode === "flag" ? <FlagForm entry={entry} onDone={() => setMode(null)} /> : null}
          {mode === "edit" ? <EditForm entry={entry} onDone={() => setMode(null)} /> : null}
        </DialogContent>
      </Dialog>
    </li>
  );
}
