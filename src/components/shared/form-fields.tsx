"use client";

import { useId } from "react";
import { useFormStatus } from "react-dom";
import { Loader2Icon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/actions/action-state";
import { cn } from "@/lib/utils";

type State = ActionState<unknown> | undefined;

export function fieldErrors(state: State, name: string): string[] | undefined {
  return state?.status === "error" ? state.fieldErrors?.[name] : undefined;
}

/** React resets uncontrolled inputs after a form action; echoed values put the user's typing back. */
export function echoed(state: State, name: string): string | undefined {
  return state?.status === "error" ? state.values?.[name] : undefined;
}

interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  errors?: string[];
  children: React.ReactNode;
  className?: string;
}

function FieldShell({ id, label, hint, errors, children, className }: FieldShellProps) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !errors?.length ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {errors?.length ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {errors[0]}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = Omit<React.ComponentProps<typeof Input>, "id" | "name"> & {
  label: string;
  name: string;
  state?: State;
  hint?: string;
  wrapperClassName?: string;
};

export function TextField({ label, name, state, hint, wrapperClassName, defaultValue, ...props }: TextFieldProps) {
  const id = useId();
  const errors = fieldErrors(state, name);
  return (
    <FieldShell id={id} label={label} hint={hint} errors={errors} className={wrapperClassName}>
      <Input
        id={id}
        name={name}
        defaultValue={echoed(state, name) ?? defaultValue}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? `${id}-error` : hint ? `${id}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  );
}

type TextAreaFieldProps = Omit<React.ComponentProps<typeof Textarea>, "id" | "name"> & {
  label: string;
  name: string;
  state?: State;
  hint?: string;
  wrapperClassName?: string;
};

export function TextAreaField({ label, name, state, hint, wrapperClassName, defaultValue, ...props }: TextAreaFieldProps) {
  const id = useId();
  const errors = fieldErrors(state, name);
  return (
    <FieldShell id={id} label={label} hint={hint} errors={errors} className={wrapperClassName}>
      <Textarea
        id={id}
        name={name}
        defaultValue={echoed(state, name) ?? defaultValue}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? `${id}-error` : hint ? `${id}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  );
}

/** Native <select> styled like an input: reliable in plain forms and on mobile keyboards. */
export function SelectField({
  label,
  name,
  state,
  hint,
  wrapperClassName,
  defaultValue,
  options,
  className,
  ...props
}: Omit<React.ComponentProps<"select">, "id" | "name"> & {
  label: string;
  name: string;
  state?: State;
  hint?: string;
  wrapperClassName?: string;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  const errors = fieldErrors(state, name);
  return (
    <FieldShell id={id} label={label} hint={hint} errors={errors} className={wrapperClassName}>
      <select
        id={id}
        name={name}
        defaultValue={echoed(state, name) ?? defaultValue}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(
          "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30",
          className,
        )}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

/** Banner for the overall result of a form submission. */
export function FormMessage({ state, className }: { state: State; className?: string }) {
  if (!state || state.status === "idle") return null;
  const isError = state.status === "error";
  if (!isError && !state.message) return null;
  return (
    <Alert variant={isError ? "destructive" : "default"} className={className} role={isError ? "alert" : "status"}>
      <AlertDescription>{state.message}</AlertDescription>
    </Alert>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} className={className} {...props}>
      {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}
