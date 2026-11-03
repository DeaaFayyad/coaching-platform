"use client";

import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/**
 * A panel that slides up from the bottom on a phone, and is a centred, width-limited dialog on anything wider: it never
 * stretches to the full width of a desktop screen. Focus is trapped while it is open, Escape and a tap outside close it, and
 * the content scrolls inside it (never the page behind). Bring your own trigger with `trigger`, or control it with `open`.
 */
export function BottomSheet({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  footer,
  children,
  className,
  initialFocus,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  /** Pinned under the scrolling content: the primary action goes here. */
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** On a device with a mouse, focus starts here (a search box, say). On a phone it does not, so the keyboard doesn't cover the sheet. */
  initialFocus?: React.RefObject<HTMLElement | null>;
}) {
  return (
    <SheetPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <SheetPrimitive.Trigger asChild>{trigger}</SheetPrimitive.Trigger> : null}
      <SheetPrimitive.Portal>
        <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none" />
        <SheetPrimitive.Content
          onOpenAutoFocus={(e) => {
            if (initialFocus?.current && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              initialFocus.current.focus();
            }
          }}
          className={cn(
            "fixed z-50 flex max-h-[88dvh] flex-col bg-popover text-popover-foreground shadow-pop outline-none",
            // Phone: attached to the bottom edge. Wider: a centred dialog with a sensible width.
            "inset-x-0 bottom-0 rounded-t-3xl pb-[env(safe-area-inset-bottom)]",
            "md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[85dvh] md:w-full md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl md:pb-0",
            "data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-8 md:data-open:zoom-in-95 md:data-open:slide-in-from-bottom-0",
            "data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-8 md:data-closed:zoom-out-95 md:data-closed:slide-out-to-bottom-0",
            "motion-reduce:animate-none",
            className,
          )}
        >
          <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30 md:hidden" />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
            <div className="grid gap-1">
              <SheetPrimitive.Title className="text-headline">{title}</SheetPrimitive.Title>
              {description ? <SheetPrimitive.Description className="text-caption text-muted-foreground">{description}</SheetPrimitive.Description> : <SheetPrimitive.Description className="sr-only">{title}</SheetPrimitive.Description>}
            </div>
            <SheetPrimitive.Close className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50" aria-label="Close">
              <XIcon className="size-5" aria-hidden />
            </SheetPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
          {footer ? <div className="shrink-0 border-t bg-popover/95 px-5 py-3">{footer}</div> : null}
        </SheetPrimitive.Content>
      </SheetPrimitive.Portal>
    </SheetPrimitive.Root>
  );
}
