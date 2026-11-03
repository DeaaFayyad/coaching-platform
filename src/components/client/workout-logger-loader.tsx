"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { SessionMediaView } from "@/lib/data/session-media";
import type { LoggerData } from "@/lib/data/training";

// The logger restores its draft from local storage on first render, so it must only ever render in the
// browser (no server render means no hydration mismatch).
const WorkoutLogger = dynamic(() => import("./workout-logger"), {
  ssr: false,
  loading: () => (
    <div className="grid gap-4" role="status" aria-label="Loading your workout">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-16 rounded-2xl" />
    </div>
  ),
});

export function WorkoutLoggerLoader({ data, media }: { data: LoggerData; media: SessionMediaView[] }) {
  return <WorkoutLogger data={data} media={media} />;
}
