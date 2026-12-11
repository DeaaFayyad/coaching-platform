"use client";

import { useEffect, useRef } from "react";
import { pageAllowedWhileRecording } from "@/lib/video/recorder/guard";

/**
 * The data guard (PLAN-v4 section 8). While a recording is on, anything that would show a page that isn't about this client
 * pauses FIRST: a link is stopped on the click itself, and a change of address made by code or the back button pauses before
 * the new page is drawn.
 */
export function useRecorderGuard(clientId: string | null, handlers: { onLeaving(url: string): void; onArrived(allowed: boolean): void }) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!clientId) return;
    const allowed = (url: string) => pageAllowedWhileRecording(url, clientId, window.location.origin);
    const check = (url?: string | URL | null) => latest.current.onArrived(allowed(url === undefined || url === null ? window.location.href : String(url)));

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      const href = link.getAttribute("href") ?? "";
      if (href.startsWith("#") || allowed(link.href)) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onLeaving(link.href);
    };
    // Code that changes the page without a link (keyboard shortcuts, redirects) goes through history.
    const { pushState, replaceState } = window.history;
    const patched = (original: History["pushState"]): History["pushState"] =>
      function (this: History, data, unused, url) {
        if (url !== undefined && url !== null) check(url);
        return original.call(this, data, unused, url);
      };
    const push = patched(pushState);
    const replace = patched(replaceState);
    window.history.pushState = push;
    window.history.replaceState = replace;
    const onPop = () => check();
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();

    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    window.addEventListener("popstate", onPop, true);
    window.addEventListener("beforeunload", onUnload);
    check();
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
      window.removeEventListener("popstate", onPop, true);
      window.removeEventListener("beforeunload", onUnload);
      if (window.history.pushState === push) window.history.pushState = pushState;
      if (window.history.replaceState === replace) window.history.replaceState = replaceState;
    };
  }, [clientId]);
}
