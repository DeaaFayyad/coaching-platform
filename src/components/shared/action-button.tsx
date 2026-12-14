"use client";

import { Loader2Icon } from "lucide-react";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { useConfirmSubmit, type ConfirmOptions } from "@/components/shared/confirm";

type Variant = React.ComponentProps<typeof Button>["variant"];
type Size = React.ComponentProps<typeof Button>["size"];

/**
 * A single-purpose button that runs a form action with hidden fields (duplicate, archive, end program...).
 * Errors and confirmations surface as toasts; destructive actions can ask for confirmation first.
 */
export function ActionButton<T = undefined>({
  action,
  fields,
  children,
  variant = "outline",
  size = "sm",
  confirm,
  className,
}: {
  action: (prev: ActionState<T>, formData: FormData) => Promise<ActionState<T>>;
  fields: Record<string, string>;
  children: React.ReactNode;
  variant?: Variant;
  size?: Size;
  confirm?: ConfirmOptions;
  className?: string;
}) {
  const [state, run, pending] = useActionState<ActionState<T>, FormData>(action, idle);
  const askThenSubmit = useConfirmSubmit();

  useEffect(() => {
    if (state.status === "error") toast.error(state.message);
    else if (state.status === "success" && state.message) toast.success(state.message);
  }, [state]);

  return (
    <form action={run}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending} className={className} onClick={confirm ? (e) => void askThenSubmit(e, confirm) : undefined}>
        {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
        {children}
      </Button>
    </form>
  );
}
