"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, TextField } from "@/components/shared/form-fields";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { acceptInvite } from "@/lib/actions/invites";
import { completeOnboarding, login, requestPasswordReset, signup, updatePassword } from "@/lib/actions/auth";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { MIN_PASSWORD_LENGTH } from "@/lib/config";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(login, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" required state={state} />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required state={state} />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Logging in…">
        Log in
      </SubmitButton>
    </form>
  );
}

export function SignupForm() {
  const [state, action] = useActionState<ActionState, FormData>(signup, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Your name" name="full_name" autoComplete="name" required state={state} />
      <TextField label="Business name (optional)" name="business_name" autoComplete="organization" state={state} hint="Shown to your clients." />
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" required state={state} />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
        state={state}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Creating account…">
        Create account
      </SubmitButton>
    </form>
  );
}

export function OnboardingForm({ defaultName, defaultBusiness }: { defaultName?: string; defaultBusiness?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(completeOnboarding, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Your name" name="full_name" autoComplete="name" required defaultValue={defaultName} state={state} />
      <TextField label="Business name (optional)" name="business_name" defaultValue={defaultBusiness} state={state} hint="Shown to your clients." />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Setting up…">
        Create my coaching space
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(requestPasswordReset, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" required state={state} />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Sending…">
        Email me a reset link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(updatePassword, idle);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
        state={state}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required state={state} />
      <FormMessage state={state} />
      <SubmitButton size="lg" pendingLabel="Saving…">
        Update password
      </SubmitButton>
    </form>
  );
}

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action] = useActionState<ActionState, FormData>(acceptInvite, idle);
  const consentError = state.status === "error" ? state.fieldErrors?.consent?.[0] : undefined;
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <TextField
        label="Choose a password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
        state={state}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <div className="grid gap-1.5">
        <div className="flex items-start gap-3">
          <Checkbox id="consent" name="consent" aria-describedby={consentError ? "consent-error" : undefined} aria-invalid={consentError ? true : undefined} className="mt-0.5 size-5" />
          <Label htmlFor="consent" className="text-sm font-normal leading-snug">
            I&apos;ve read how my information is used (above) and I&apos;m happy for my coach to see the health and training information I enter.
          </Label>
        </div>
        {consentError ? (
          <p id="consent-error" role="alert" className="text-xs text-destructive">
            {consentError}
          </p>
        ) : null}
      </div>
      <FormMessage state={state} />
      <SubmitButton size="lg" className="h-12 text-base" pendingLabel="Setting up…">
        Create my account
      </SubmitButton>
    </form>
  );
}
