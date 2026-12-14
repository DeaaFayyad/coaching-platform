"use client";

import { useActionState, useState } from "react";
import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/shared/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword, updateBranding, updateProfile } from "@/lib/actions/account";
import { LogoUploader } from "@/components/shared/logo-uploader";
import { idle, type ActionState } from "@/lib/actions/action-state";
import { contrastRatio, readableOn } from "@/lib/brand/contrast";
import { TIMEZONE_OPTIONS } from "@/lib/format/au";

export function ProfileForm({ fullName, timezone, email, emailSummary }: { fullName: string; timezone: string; email: string; emailSummary: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(updateProfile, idle);
  const options: { value: string; label: string }[] = TIMEZONE_OPTIONS.map((o) => ({ ...o }));
  if (!options.some((o) => o.value === timezone)) options.push({ value: timezone, label: timezone });
  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Name" name="full_name" required autoComplete="name" defaultValue={fullName} state={state} />
      <TextField label="Email" name="email_readonly" value={email} readOnly disabled hint="Your sign-in email can't be changed here." />
      <SelectField label="Timezone" name="timezone" defaultValue={timezone} options={options} state={state} hint="Used for your check-in days and daily logs." />
      <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
        <input type="checkbox" name="email_summary" defaultChecked={emailSummary} className="mt-0.5 size-5" />
        <span>
          Email me a daily summary when something is waiting
          <span className="block text-xs text-muted-foreground">One short email with counts only (never what a message says). You&apos;ll still see everything in the app.</span>
        </span>
      </label>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
      </div>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(changePassword, idle);
  return (
    <form action={action} className="grid gap-4" noValidate key={state.status === "success" ? "done" : "form"}>
      <TextField label="New password" name="password" type="password" autoComplete="new-password" required state={state} hint="At least 10 characters." />
      <TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required state={state} />
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Changing…">Change password</SubmitButton>
      </div>
    </form>
  );
}

export function BrandingForm({ businessName, shortName, brandColour, logoUrl, coachId }: { businessName: string | null; shortName: string | null; brandColour: string; logoUrl: string | null; coachId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(updateBranding, idle);
  const [colour, setColour] = useState(brandColour);
  const text = readableOn(colour);
  const ratio = contrastRatio(colour, text);

  return (
    <form action={action} className="grid gap-4" noValidate>
      <TextField label="Business name" name="business_name" defaultValue={businessName ?? ""} state={state} hint="Shown to your clients instead of your own name." />
      <TextField label="Short name (optional)" name="short_name" defaultValue={shortName ?? ""} state={state} maxLength={30} hint="Used in the app header on a phone, where a long business name gets cut off. Leave blank to use the business name." />
      <LogoUploader coachId={coachId} logoUrl={logoUrl} />
      <div className="grid gap-1.5">
        <Label htmlFor="brand_colour">Brand colour</Label>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label="Pick brand colour"
            value={colour}
            onChange={(e) => setColour(e.target.value)}
            className="h-10 w-14 cursor-pointer rounded-md border bg-transparent p-1"
          />
          <Input id="brand_colour" name="brand_colour" value={colour} onChange={(e) => setColour(e.target.value)} className="max-w-32 font-mono" maxLength={7} />
        </div>
        <div className="mt-1 flex items-center gap-3">
          <span className="rounded-lg px-4 py-2 text-sm font-medium" style={{ backgroundColor: colour, color: text }}>
            Client button preview
          </span>
          <span className="text-xs text-muted-foreground">Contrast {ratio.toFixed(1)}:1 (text colour is chosen automatically)</span>
        </div>
      </div>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save branding</SubmitButton>
      </div>
    </form>
  );
}
