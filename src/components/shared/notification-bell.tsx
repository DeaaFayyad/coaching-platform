"use client";

import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/actions/messages";
import type { NotificationView } from "@/lib/data/notifications";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/**
 * In-app notifications. Realtime tells us "something new arrived for you" and we re-render from the server, so what
 * is shown always comes through the same row-level-security-checked queries as everything else.
 */
export function NotificationBell({ userId, items, unread, size = "icon" }: { userId: string; items: NotificationView[]; unread: number; size?: "icon" | "icon-lg" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    // Each bell needs its own channel: the sidebar and the phone menu can both be on the page, and asking for a name that
    // is already subscribed throws.
    const channel = supabase
      .channel(`notifications:${userId}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, (payload) => {
        const { id, title } = payload.new as { id?: string; title?: string };
        if (title) toast(title, { id }); // the id keeps two bells from announcing it twice
        router.refresh();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size={size} className="relative" aria-label={unread > 0 ? `Notifications, ${unread > 9 ? "9+" : unread} unread` : "Notifications"}>
          <BellIcon aria-hidden />
          {unread > 0 ? (
            <span aria-hidden className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          {unread > 0 ? (
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-4 hover:underline"
              onClick={async () => {
                await markAllNotificationsRead({});
                router.refresh();
              }}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        {items.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">You&apos;re all caught up.</p>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={n.link ?? "#"}
                  onClick={() => {
                    setOpen(false);
                    if (!n.read) void markNotificationRead({ id: n.id }).then(() => router.refresh());
                  }}
                  className={cn("grid gap-0.5 px-3 py-2.5 text-sm outline-none hover:bg-muted focus-visible:bg-muted", !n.read && "bg-primary/5")}
                >
                  <span className={cn(!n.read && "font-medium")}>{n.title}</span>
                  {n.body ? <span className="text-muted-foreground">{n.body}</span> : null}
                  <span className="text-xs text-muted-foreground">{when(n.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
