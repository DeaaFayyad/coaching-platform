"use client";

import { useEffect, useState } from "react";

type Sentinel = { release: () => Promise<void> };

/**
 * Keeps the screen awake while `enabled`. Gives it back when turned off or the page goes away, and asks again when the person
 * returns to the tab (the browser drops the lock whenever the page is hidden). "unsupported" where the browser can't do it.
 */
export function useWakeLock(enabled: boolean): "on" | "off" | "unsupported" {
  const supported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!enabled || !supported) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const s = await (navigator as unknown as { wakeLock: { request: (t: "screen") => Promise<Sentinel> } }).wakeLock.request("screen");
        if (cancelled) return void s.release();
        sentinel = s;
        setHeld(true);
      } catch {
        setHeld(false); // refused (low battery, not visible): the workout carries on
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
      setHeld(false);
    };
  }, [enabled, supported]);

  return !supported ? "unsupported" : enabled && held ? "on" : "off";
}
