"use client";

import { ErrorPanel } from "@/components/shared/error-panel";

export default function CoachError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorPanel error={error} reset={reset} />;
}
