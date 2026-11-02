"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { FormMessage, SubmitButton, TextField, fieldErrors } from "@/components/shared/form-fields";
import { saveAiSettings } from "@/lib/actions/ai";
import { idle } from "@/lib/actions/safe-action";

export interface AiSettingsView {
  enabled: boolean;
  disclosed: boolean;
  digestsEnabled: boolean;
  limits: { perHour: number; perDay: number; monthlyTokens: number };
  ceilings: { perHour: number; perDay: number; monthlyTokens: number };
  /** "mock" is the offline demo mode. */
  provider: "anthropic" | "mock";
  configured: boolean;
  model: string;
  usage: { requests: number; tokens: number; costAud: number };
}

const n = (v: number) => new Intl.NumberFormat("en-AU").format(v);

export function AiSettingsForm({ view }: { view: AiSettingsView }) {
  const [state, action] = useActionState(saveAiSettings, idle);
  useEffect(() => {
    if (state.status === "success" && state.message) toast.success(state.message);
  }, [state]);
  const ackError = fieldErrors(state, "acknowledge")?.[0];
  const tokenPercent = view.limits.monthlyTokens > 0 ? Math.min(100, Math.round((view.usage.tokens / view.limits.monthlyTokens) * 100)) : 0;

  return (
    <form action={action} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {!view.configured
          ? "AI isn't set up on this deployment yet (no API key). Everything else works as normal."
          : view.provider === "mock"
            ? "Demo mode: answers are canned and nothing leaves this server."
            : `Using ${view.model}.`}
      </p>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="ai_enabled" defaultChecked={view.enabled} className="mt-0.5 size-4" />
        <span>
          Use AI to help me
          <span className="block text-xs text-muted-foreground">Check-in briefs, reply drafts in your voice, weekly summaries, risk explanations and Ask. AI never sends anything: you review and send.</span>
        </span>
      </label>

      {!view.disclosed ? (
        <div className="grid gap-1.5 rounded-lg border p-3 text-sm">
          <p className="font-medium">Before you switch AI on</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>For each request your clients&apos; first names, numbers and the text they write are sent to Anthropic, which processes it outside Australia. Never emails, photos or surnames.</li>
            <li>Check-ins that mention pain, injury, eating or self-harm are flagged for you and get no AI advice or draft.</li>
            <li>You can switch AI off for any one client, and clients are told in their invite.</li>
          </ul>
          <label className="mt-1 flex items-start gap-2">
            <input type="checkbox" name="acknowledge" aria-describedby={ackError ? "ack-error" : undefined} className="mt-0.5 size-4" />
            <span>I understand, and I&apos;ll mention AI use in my own client agreement.</span>
          </label>
          {ackError ? (
            <p id="ack-error" role="alert" className="text-xs text-destructive">
              {ackError}
            </p>
          ) : null}
        </div>
      ) : null}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="digests_enabled" defaultChecked={view.digestsEnabled} className="mt-0.5 size-4" />
        <span>
          Prepare weekly summary drafts each Monday
          <span className="block text-xs text-muted-foreground">Always drafts for you to approve. They work without AI too (numbers only).</span>
        </span>
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Requests per hour" name="max_requests_per_hour" type="number" min={1} max={view.ceilings.perHour} defaultValue={view.limits.perHour} state={state} hint={`Maximum ${n(view.ceilings.perHour)}`} />
        <TextField label="Requests per day" name="max_requests_per_day" type="number" min={1} max={view.ceilings.perDay} defaultValue={view.limits.perDay} state={state} hint={`Maximum ${n(view.ceilings.perDay)}`} />
        <TextField label="Monthly token budget (your limit)" name="monthly_token_budget" type="number" min={10000} step={10000} defaultValue={view.limits.monthlyTokens} state={state} hint={`Maximum ${n(view.ceilings.monthlyTokens)}`} />
      </div>

      <div className="grid gap-3 rounded-lg bg-muted p-3 text-sm" aria-label="This month's AI use" role="group">
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-medium">Tokens used this month</span>
            <span className="tabular-nums">
              <strong>{n(view.usage.tokens)}</strong> of {n(view.limits.monthlyTokens)}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Tokens used this month"
            aria-valuemin={0}
            aria-valuemax={view.limits.monthlyTokens}
            aria-valuenow={Math.min(view.usage.tokens, view.limits.monthlyTokens)}
            className="h-2 overflow-hidden rounded-full bg-background"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${tokenPercent}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">
            Your limit {n(view.limits.monthlyTokens)} (maximum {n(view.ceilings.monthlyTokens)}).
            {tokenPercent >= 90 ? " Nearly used up: AI pauses at the limit until next month." : ""}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-muted-foreground">Requests</dt>
            <dd className="font-semibold tabular-nums">{n(view.usage.requests)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Estimated cost</dt>
            <dd className="font-semibold tabular-nums">{view.usage.costAud === 0 ? "$0.00" : `$${view.usage.costAud.toFixed(2)}`} AUD</dd>
          </div>
        </dl>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">The ceilings are set by whoever runs this app; you can only go lower. Cost is an estimate from public prices.</p>

      <FormMessage state={state} />
      <SubmitButton pendingLabel="Saving…" className="justify-self-start">
        Save AI settings
      </SubmitButton>
    </form>
  );
}
