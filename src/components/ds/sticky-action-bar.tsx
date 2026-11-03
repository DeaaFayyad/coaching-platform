import { cn } from "@/lib/utils";

/**
 * The main action of a screen, pinned where a thumb reaches it: the bottom of the content column, above the tab bar on a phone,
 * with the home-indicator inset respected. It stays inside the centred column on a wide screen (it is `sticky`, not `fixed`).
 */
export function StickyActionBar({ children, aboveNav = false, className }: { children: React.ReactNode; aboveNav?: boolean; className?: string }) {
  return (
    <div
      className={cn("sticky z-10 -mx-4 border-t bg-background/90 px-4 py-3 backdrop-blur supports-backdrop-filter:bg-background/75", className)}
      style={{ bottom: aboveNav ? "calc(var(--bottom-nav-h, 4.5rem) + env(safe-area-inset-bottom))" : "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-lg flex-col gap-2 sm:flex-row sm:justify-end [&>*]:min-h-12">{children}</div>
    </div>
  );
}
