"use client";

import { DownloadIcon, ShareIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { isIosDevice } from "@/lib/pwa/platform";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

const KEY = "install-prompt-dismissed";
const readDismissed = () => {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Offers "install this app": a real install button where the browser supports it (Android, desktop Chrome), and the
 * Share-sheet instructions on iPhone, where there is no install event. Hidden once installed or dismissed.
 */
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [installed] = useState(isInstalled);
  const [ios] = useState(() => isIosDevice(navigator.userAgent, navigator.maxTouchPoints));

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (installed || dismissed || (!event && !ios)) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      // private mode: it will just come back next visit
    }
  };

  return (
    <aside aria-label="Install the app" className="flex items-start gap-3 rounded-xl border bg-muted/50 p-3 text-sm">
      <div className="grid flex-1 gap-2">
        <p className="font-medium">Put this on your home screen</p>
        {event ? (
          <>
            <p className="text-muted-foreground">It opens like any other app, full screen, and your workout stays on your phone if the signal drops.</p>
            <Button type="button" size="lg" className="h-11 justify-self-start" onClick={() => void event.prompt().then(dismiss)}>
              <DownloadIcon aria-hidden /> Install
            </Button>
          </>
        ) : (
          <p className="text-muted-foreground">
            Tap <ShareIcon className="inline size-4 align-text-bottom" aria-label="Share" /> in Safari, then <strong>Add to Home Screen</strong>.
          </p>
        )}
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label="Hide this" onClick={dismiss}>
        <XIcon aria-hidden />
      </Button>
    </aside>
  );
}
