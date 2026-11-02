"use client";

import { useEffect } from "react";
import { trackEvent } from "@/lib/actions/hub";
import type { EVENT_NAMES } from "@/lib/validation/hub";

/** Records one usage event per browser session (our own database; no third party). Renders nothing. */
export function TrackOnce({ name, clientId }: { name: (typeof EVENT_NAMES)[number]; clientId?: string }) {
  useEffect(() => {
    const key = `fitnessapp:event:${name}:${clientId ?? "self"}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* no storage: record it anyway */
    }
    void trackEvent({ name, client_id: clientId });
  }, [name, clientId]);
  return null;
}
