"use client";

import { Smartphone, Users } from "lucide-react";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { idle } from "@/lib/actions/action-state";
import { demoSignIn } from "@/lib/actions/demo";

/** The public demo's only way in: no email, no password. */
export function DemoButtons() {
  const [state, action, pending] = useActionState(demoSignIn, idle);
  return (
    <form action={action} className="grid gap-3">
      {state.status === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" name="role" value="coach" size="lg" className="h-11" disabled={pending}>
        <Users aria-hidden />
        Try as coach
      </Button>
      <Button type="submit" name="role" value="client" size="lg" variant="outline" className="h-11" disabled={pending}>
        <Smartphone aria-hidden />
        Try as client
      </Button>
    </form>
  );
}
