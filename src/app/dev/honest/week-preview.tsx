"use client";

import { useState } from "react";
import { ToneHint } from "@/components/ai/tone-hint";
import { WeekStoryPanel } from "@/components/ai/week-story-panel";
import { Textarea } from "@/components/ui/textarea";

/** Preview only: the panel with a reply box beside it, so "Add to reply" and the tone hint can be tried. */
export function WeekPreview() {
  const [reply, setReply] = useState("You need to get back on track and make up for it with extra cardio. No excuses.");
  return (
    <>
      <WeekStoryPanel
        checkInId="00000000-0000-4000-8000-000000000001"
        firstName="Mia"
        onUseQuestion={(q) => setReply((r) => (r.trim() ? `${r.trimEnd()}\n\n${q}` : q))}
        week={{
          patterns: ["Stress was named on 3 of 4 logs.", "Poor sleep came with 2 of the 3 off days."],
          worth: ["Marked training as on plan on 2 scheduled days with no session logged (Mon 02/11, Tue 03/11). It may be a logging gap rather than a skipped session."],
          daysLogged: 9,
          ai: { available: true },
        }}
      />
      <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} className="text-base" aria-label="Reply" />
      <ToneHint text={reply} />
    </>
  );
}
