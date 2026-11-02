"use client";

import { useEffect } from "react";

/** Registers the service worker in production only: in development a cached asset would hide the changes being made. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not fatal: the app simply works without offline support.
    });
  }, []);
  return null;
}
