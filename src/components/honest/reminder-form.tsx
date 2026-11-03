"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { savePreferences } from "@/lib/actions/hub";

/** When to be asked "How did today go?", or not at all. The time is in the client's own timezone. */
export function ReminderForm({ time, enabled, trainingNudge = false, usualTime = null }: { time: string; enabled: boolean; trainingNudge?: boolean; /** Their usual training time in words, when they have a regular one. */ usualTime?: string | null }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [at, setAt] = useState(time.slice(0, 5));
  const [nudge, setNudge] = useState(trainingNudge);
  const [pending, start] = useTransition();
  const changed = on !== enabled || at !== time.slice(0, 5) || nudge !== trainingNudge;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await callAction(savePreferences({ quick_log_nudges: on, quick_log_time: at, training_time_nudge: nudge }), { success: "Saved" });
          if (res) router.refresh();
        });
      }}
    >
      <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-medium">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-5" />
        Remind me each evening to log how the day went
      </label>
      <div className="grid gap-1.5">
        <Label htmlFor="reminder-time">Time</Label>
        <Input id="reminder-time" type="time" value={at} disabled={!on} onChange={(e) => setAt(e.target.value)} className="h-12 w-40 text-base" />
        <p className="text-xs text-muted-foreground">It&apos;s a quiet in-app reminder, sent once, and never mentions a streak or what you haven&apos;t done.</p>
      </div>
      <div className="grid gap-1 border-t pt-3">
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm font-medium">
          <input type="checkbox" checked={nudge} onChange={(e) => setNudge(e.target.checked)} className="size-5" />
          Nudge me shortly before my usual training time
        </label>
        <p className="text-xs text-muted-foreground">
          {usualTime ? `Your workouts usually start around ${usualTime}. ` : "Once you have a few workouts with a regular time, this can work out when that is. "}
          One quiet in-app note, never at night, never if you&apos;ve already trained, and it never mentions what you haven&apos;t done. Off until you turn it on.
        </p>
      </div>
      <Button type="submit" className="w-fit" disabled={!changed || pending || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)} aria-busy={pending}>
        Save
      </Button>
    </form>
  );
}
