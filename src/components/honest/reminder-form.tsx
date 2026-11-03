"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { savePreferences } from "@/lib/actions/hub";

/** When to be asked "How did today go?", or not at all. The time is in the client's own timezone. */
export function ReminderForm({ time, enabled }: { time: string; enabled: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [at, setAt] = useState(time.slice(0, 5));
  const [pending, start] = useTransition();
  const changed = on !== enabled || at !== time.slice(0, 5);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await callAction(savePreferences({ quick_log_nudges: on, quick_log_time: at }), { success: "Saved" });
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
      <Button type="submit" className="w-fit" disabled={!changed || pending || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)} aria-busy={pending}>
        Save
      </Button>
    </form>
  );
}
