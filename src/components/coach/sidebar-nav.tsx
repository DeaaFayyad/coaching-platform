"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { COACH_NAV, isActive, type NavBadges } from "./nav";

export function SidebarNav({ onNavigate, badges }: { onNavigate?: () => void; badges?: NavBadges }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="grid gap-1">
      {COACH_NAV.map((item) => {
        const active = isActive(pathname, item);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <item.icon className="size-4" aria-hidden />
            <span className="flex-1">{item.label}</span>
            {item.badge && badges && badges[item.badge] > 0 ? (
              <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-primary-foreground">
                <span aria-hidden>{badges[item.badge] > 99 ? "99+" : badges[item.badge]}</span>
                <span className="sr-only">{badges[item.badge]} waiting</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
