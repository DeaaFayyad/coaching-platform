"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { SessionMediaView } from "@/lib/data/session-media";
import type { Readiness } from "@/lib/readiness/spec";
import type { ClientRequest } from "@/lib/requests/rules";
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

export function WorkoutLoggerLoader({ data, media, requests, shownCounts, timeZone, readiness }: { data: LoggerData; media: SessionMediaView[]; requests: ClientRequest[]; shownCounts: Record<string, number>; timeZone: string; readiness: Readiness | null }) {
  return <WorkoutLogger data={data} media={media} requests={requests} shownCounts={shownCounts} timeZone={timeZone} readiness={readiness} />;
}
