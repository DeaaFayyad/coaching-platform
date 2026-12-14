"use client";

import { Loader2Icon, PlayIcon } from "lucide-react";
import { useActionState } from "react";
import { FormMessage } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { startSession } from "@/lib/actions/workouts";

export function StartSessionButton({
  dayId,
  children,
  variant = "default",
}: {
  dayId?: string;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(startSession, idle);
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="program_day_id" value={dayId ?? ""} />
      <Button type="submit" variant={variant} className="h-12 w-full text-base" disabled={pending} aria-busy={pending}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <PlayIcon aria-hidden />}
        {children}
      </Button>
      <FormMessage state={state} />
    </form>
  );
}
