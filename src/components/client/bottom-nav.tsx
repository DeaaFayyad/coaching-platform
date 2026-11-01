"use client";

import { DumbbellIcon, HomeIcon, TrendingUpIcon, UserIcon, UtensilsIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

/** Grows as phases land: Chat. */
export const CLIENT_TABS: Tab[] = [
  { href: "/client", label: "Today", icon: HomeIcon, exact: true },
  { href: "/client/train", label: "Train", icon: DumbbellIcon },
  { href: "/client/food", label: "Food", icon: UtensilsIcon },
  { href: "/client/progress", label: "Progress", icon: TrendingUpIcon },
  { href: "/client/account", label: "Account", icon: UserIcon },
];

export function BottomNav() {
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
                <tab.icon className="size-6" aria-hidden />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
