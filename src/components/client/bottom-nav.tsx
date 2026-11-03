"use client";

import { DumbbellIcon, HomeIcon, MessageCircleIcon, TrendingUpIcon, UtensilsIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

/** Five tabs is the most a phone fits comfortably; Account lives in the header. */
export const CLIENT_TABS: Tab[] = [
  { href: "/client", label: "Today", icon: HomeIcon, exact: true },
  { href: "/client/train", label: "Train", icon: DumbbellIcon },
  { href: "/client/food", label: "Food", icon: UtensilsIcon },
  { href: "/client/chat", label: "Chat", icon: MessageCircleIcon },
  { href: "/client/progress", label: "Progress", icon: TrendingUpIcon },
];

export function BottomNav({ chatUnread = 0 }: { chatUnread?: number }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-lg">
        {CLIENT_TABS.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <span className="relative">
                  <tab.icon className="size-6" aria-hidden />
                  {tab.href === "/client/chat" && chatUnread > 0 ? (
                    <span className="absolute -right-2 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground">
                      <span aria-hidden>{chatUnread > 9 ? "9+" : chatUnread}</span>
                      <span className="sr-only">{chatUnread} unread</span>
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
