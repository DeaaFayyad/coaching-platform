"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { savePreferences } from "@/lib/actions/hub";
import { HEADLINE_METRICS } from "@/lib/validation/hub";

export const METRIC_COPY: Record<(typeof HEADLINE_METRICS)[number], { label: string; hint: string }> = {
  strength: { label: "Strength", hint: "Your main lifts and personal records" },
  consistency: { label: "Consistency", hint: "How often you train, week by week" },
  body: { label: "Body measurements", hint: "Waist and the like, not the scale" },
  nutrition: { label: "Food logging", hint: "Days you log what you eat" },
  habits: { label: "Steps and habits", hint: "Daily habits like steps and sleep" },
};

/**
 * Choose a main goal and up to three things to put first. The client picks; the coach can set a default or change it later
 * (and so can the client). Works for either: a coach passes the client's id.
 */
export function HubSetupForm({ clientId, goal, metrics, onDone }: { clientId?: string; goal: string | null; metrics: string[]; onDone?: () => void }) {
  const router = useRouter();
  const [mainGoal, setMainGoal] = useState(goal ?? "");
  const [picked, setPicked] = useState<string[]>(metrics);
  const [pending, start] = useTransition();
  const toggle = (m: string) => setPicked((p) => (p.includes(m) ? p.filter((x) => x !== m) : p.length >= 3 ? p : [...p, m]));

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await callAction(savePreferences({ client_id: clientId, main_goal: mainGoal.trim() || null, headline_metrics: picked as (typeof HEADLINE_METRICS)[number][] }));
          if (res) {
            toast.success("Saved");
            router.refresh();
            onDone?.();
          }
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="hub-goal">What is your main goal?</Label>
        <Input id="hub-goal" value={mainGoal} maxLength={160} onChange={(e) => setMainGoal(e.target.value)} placeholder="e.g. Squat my bodyweight, or feel strong and energetic" className="h-12 text-base" />
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">What do you want to see first? Pick up to three.</legend>
        {HEADLINE_METRICS.map((m) => {
          const on = picked.includes(m);
          return (
            <label key={m} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input type="checkbox" checked={on} disabled={!on && picked.length >= 3} onChange={() => toggle(m)} className="mt-0.5 size-5" />
              <span className="text-sm font-medium">
                {METRIC_COPY[m].label}
                <span className="block text-xs font-normal text-muted-foreground">{METRIC_COPY[m].hint}</span>
              </span>
            </label>
          );
        })}
        <p className="text-xs text-muted-foreground">{picked.length} of 3 chosen. You can change this any time.</p>
      </fieldset>
      <Button type="submit" className="h-12 text-base" disabled={pending} aria-busy={pending}>
        Save
      </Button>
    </form>
  );
}

export function HubSetupDialog({ clientId, goal, metrics, label = "Customise" }: { clientId?: string; goal: string | null; metrics: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <SlidersHorizontalIcon aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your goal and what you want to see</DialogTitle>
          <DialogDescription>These shape the top of your progress page.</DialogDescription>
        </DialogHeader>
        <HubSetupForm clientId={clientId} goal={goal} metrics={metrics} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
