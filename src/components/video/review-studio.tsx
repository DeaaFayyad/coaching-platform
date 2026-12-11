"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { StudioData } from "@/lib/data/video-studio";
import { Preflight, StreamPreview } from "./preflight";
import { useRecorder, type RecordingTarget } from "./recorder-provider";
import { ReviewTake } from "./review-take";
import { StudioPanel } from "./studio-panel";
import { UnsentRecordings } from "./unsent";

const TABS = [
  ["", "Overview"],
  ["?tab=progress", "Progress"],
  ["?tab=training", "Training"],
  ["?tab=nutrition", "Nutrition"],
  ["?tab=checkins", "Check-ins"],
] as const;

/** The recorder beside the client's week. Everything on this page is about one client (the data guard relies on that). */
export function ReviewStudio({ target, data, consented, canTrim, timeZone }: { target: RecordingTarget; data: StudioData; consented: boolean; canTrim: boolean; timeZone: string }) {
  const r = useRecorder();
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const active = r.phase === "recording" || r.phase === "paused";
  const mine = r.target?.clientId === target.clientId;
  const firstName = target.clientName.split(/\s+/)[0];
  const camera = r.camera ?? preview;

  let main: React.ReactNode;
  if (active && mine) {
    main = (
      <section aria-label="Recording now" className="grid gap-3">
        {r.engineMode === "camera" && camera ? <StreamPreview stream={camera} className="aspect-video w-full" /> : null}
        {r.engineMode === "camera" ? (
          <p className="text-sm text-muted-foreground">Talk to {firstName}. The controls are at the bottom of the screen; press M to mark a moment.</p>
        ) : (
          <div className="grid gap-2 rounded-xl border p-3">
            <p className="text-sm">Your screen is being recorded. Walk {firstName} through anything of theirs; recording follows you between these.</p>
            <div className="flex flex-wrap gap-2">
              {TABS.map(([query, label]) => (
                <Button key={label} asChild size="sm" variant="outline">
                  <Link href={`/coach/clients/${target.clientId}${query}`}>{label}</Link>
                </Button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  } else if (r.phase !== "idle" && !mine) {
    main = (
      <p role="status" className="rounded-xl border p-3 text-sm">
        There&apos;s a recording for {r.target?.clientName} you haven&apos;t finished with.{" "}
        <Link href={r.target?.returnHref ?? "/coach"} className="font-medium underline underline-offset-4">
          Go back to it
        </Link>
        .
      </p>
    );
  } else if (r.phase === "review" && r.take) {
    main = <ReviewTake key={r.take.recording.id} take={r.take} canTrim={canTrim} />;
  } else {
    main = <Preflight target={target} consented={consented} onStream={setPreview} />;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="grid min-w-0 gap-4">
        {main}
        <UnsentRecordings target={target} timeZone={timeZone} />
      </div>
      <aside aria-label={`${firstName}'s week`}>
        <StudioPanel data={data} recording={active && mine} screen={r.engineMode !== "camera"} onInsert={(kind) => r.mark(kind)} />
      </aside>
    </div>
  );
}
