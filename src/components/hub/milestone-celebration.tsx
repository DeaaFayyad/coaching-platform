"use client";

import { PartyPopperIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { markMilestonesSeen, trackEvent } from "@/lib/actions/hub";
import { countedTitle } from "@/lib/stats/merge-prs";

interface Item {
  key: string;
  title: string;
  detail: string;
  /** Every milestone this entry stands for, and how many that is. */
  keys: string[];
  count: number;
}

/** A warm, dismissible card for milestones the client hasn't seen. Dismissing it marks them seen. Never a prompt to do more. */
export function MilestoneCelebration({ items, clientId }: { items: Item[]; clientId: string }) {
  const [open, setOpen] = useState(true);
  if (!open || items.length === 0) return null;
  const shown = items.slice(0, 3);
  return (
    <Card className="border-primary/40 bg-primary/5" role="region" aria-label="New milestones">
      <CardContent className="flex items-start gap-3 pt-4">
        <PartyPopperIcon className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
        <div className="grid min-w-0 flex-1 gap-1">
          {shown.map((m) => (
            <p key={m.key}>
              <span className="font-semibold">{countedTitle(m.title, m.count)}</span> <span className="text-sm text-muted-foreground">{m.detail}</span>
            </p>
          ))}
          {items.length > shown.length ? <p className="text-sm text-muted-foreground">and {items.length - shown.length} more.</p> : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Dismiss"
          onClick={() => {
            setOpen(false);
            void markMilestonesSeen({ keys: items.flatMap((m) => m.keys).slice(0, 100) });
            void trackEvent({ name: "milestone_seen", client_id: clientId, props: { count: items.length } });
          }}
        >
          <XIcon aria-hidden />
        </Button>
      </CardContent>
    </Card>
  );
}
