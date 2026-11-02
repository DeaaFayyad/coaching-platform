"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** The wizard restores an on-device draft, so it renders in the browser only (no server/client mismatch). */
export const CheckInWizardLoader = dynamic(() => import("./check-in-wizard").then((m) => m.CheckInWizard), {
  ssr: false,
  loading: () => (
    <div className="grid gap-5" aria-busy="true">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-56 w-full rounded-2xl" />
      <Skeleton className="h-12 w-full" />
    </div>
  ),
});
