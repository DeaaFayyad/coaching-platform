"use client";

import { Loader2Icon, RepeatIcon } from "lucide-react";
import { useActionState } from "react";
import { FormMessage } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { repeatWorkout } from "@/lib/actions/workouts";

/** "Repeat this workout": starts a new session from a finished one, with last time's weights as the starting point. */
export function RepeatWorkoutButton({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(repeatWorkout, idle);
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="session_id" value={sessionId} />
      <Button type="submit" className="h-11" disabled={pending} aria-busy={pending}>
        {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <RepeatIcon aria-hidden />} Repeat this workout
      </Button>
      <FormMessage state={state} />
    </form>
  );
}
