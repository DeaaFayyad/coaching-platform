"use client";

import { TrendingUpIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decideProgression } from "@/lib/actions/progression";
import type { Progression } from "@/lib/training/progression";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 });

/** Lifts that look ready for a bit more weight. A suggestion only: Approve sets the plan's target from this week on, "Not now" puts it away. */
export function ProgressionPanel({ clientId, firstName, suggestions }: { clientId: string; firstName: string; suggestions: Progression[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (suggestions.length === 0) return null;
  const decide = (key: string, decision: "approved" | "dismissed") =>
    start(async () => {
      const res = await decideProgression({ client_id: clientId, key, decision });
      if (!res.ok) return void toast.error(res.message);
      toast.success(decision === "approved" ? "Plan updated from this week" : "Put away");
      router.refresh();
    });
  return (
    <section aria-labelledby="progression" className="grid gap-2 rounded-2xl bg-brand-soft p-4">
      <h2 id="progression" className="flex items-center gap-2 text-headline text-brand-soft-foreground">
        <TrendingUpIcon className="size-5" aria-hidden /> Ready for a little more?
      </h2>
      <p className="text-caption text-brand-soft-foreground">Worked out from {firstName}&apos;s own sets. Nothing changes until you approve it.</p>
      <ul className="grid gap-2">
        {suggestions.map((s) => (
          <li key={s.key} className="grid gap-1.5 rounded-xl bg-card p-3">
            <p className="text-body font-medium">
              {s.name}: {nf.format(s.fromKg)} kg to {nf.format(s.toKg)} kg
            </p>
            <p className="text-caption text-muted-foreground">{s.reason}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={pending} onClick={() => decide(s.key, "approved")}>
                Set {nf.format(s.toKg)} kg in the plan
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => decide(s.key, "dismissed")}>
                Not now
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
