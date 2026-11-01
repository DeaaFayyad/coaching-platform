"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/coach/nutrition/foods", label: "Foods" },
  { href: "/coach/nutrition/recipes", label: "Recipes" },
  { href: "/coach/nutrition/plans", label: "Meal plans" },
];

export function NutritionSubnav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Nutrition" className="mb-5 flex gap-1 border-b">
      {TABS.map((t) => {
        const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
