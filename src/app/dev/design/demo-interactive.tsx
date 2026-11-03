"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { Confetti } from "@/components/ds/confetti";
import { SegmentedControl } from "@/components/ds/segmented-control";
import { Button } from "@/components/ui/button";

/** The parts of the design system that need a browser: choosing, opening, toasting, celebrating. */
export function DemoInteractive() {
  const [range, setRange] = useState<"since" | "12w" | "4w">("12w");
  const [burst, setBurst] = useState(0);
  return (
    <div className="grid gap-4">
      <SegmentedControl label="Range" value={range} onChange={setRange} fullWidth options={[{ value: "since", label: "Since I started" }, { value: "12w", label: "12 weeks" }, { value: "4w", label: "4 weeks" }]} />
      <div className="flex flex-wrap gap-2">
        <BottomSheet
          title="Plate calculator"
          description="Which plates to load for 82.5 kg on a 20 kg bar."
          trigger={<Button variant="outline">Open a sheet</Button>}
          footer={<Button className="h-12 w-full text-base">Done</Button>}
        >
          <p className="py-2 text-body">Per side: 25 + 5 + 1.25 kg. Sheets slide up on a phone and are a centred dialog on a desktop.</p>
        </BottomSheet>
        <Button variant="outline" onClick={() => toast.success("Workout saved")}>
          Success toast
        </Button>
        <Button variant="outline" onClick={() => toast.error("That didn't save. Try again.")}>
          Error toast
        </Button>
        <Button variant="outline" onClick={() => setBurst((n) => n + 1)}>
          Milestone confetti
        </Button>
        {burst > 0 ? <Confetti key={burst} /> : null}
      </div>
      <p className="text-caption text-muted-foreground">Selected range: {range}</p>
    </div>
  );
}
