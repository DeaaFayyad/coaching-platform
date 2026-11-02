import type { Metadata } from "next";
import { WifiOffIcon } from "lucide-react";
import { appName } from "@/lib/env";

export const metadata: Metadata = { title: "You're offline" };

/**
 * Shown by the service worker when a page can't be reached. It is the only HTML page the worker ever stores, and it
 * contains nothing personal: signed-in pages are never cached (D-101).
 */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted">
        <WifiOffIcon className="size-7 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">You&apos;re offline</h1>
      <p className="text-muted-foreground">
        {appName()} needs a connection to load your latest plan and messages. Anything you were typing in a workout is saved on your phone and will still be there when you&apos;re back.
      </p>
      {/* A real navigation, not a client-side route change: retrying must go back through the network. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="inline-flex h-12 items-center rounded-lg bg-primary px-5 font-medium text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        Try again
      </a>
    </main>
  );
}
