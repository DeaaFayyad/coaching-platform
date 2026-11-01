import Link from "next/link";
import { BottomNav } from "@/components/client/bottom-nav";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { readableOn, safeBrand } from "@/lib/brand/contrast";
import { requireClient } from "@/lib/auth/session";

/**
 * Client shell: mobile-first, single column, bottom tab bar. The coach's brand colour is applied by
 * overriding the theme's primary colour, with text colour picked for contrast (white-label, D-041).
 */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireClient();
  const brand = safeBrand(ctx.coach.brand_colour);
  const style = { "--primary": brand, "--primary-foreground": readableOn(brand), "--ring": brand } as React.CSSProperties;

  return (
    <div style={style} className="min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Link href="/client" className="flex items-center gap-2 font-semibold tracking-tight">
            <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">
              {ctx.coachName.slice(0, 1).toUpperCase()}
            </span>
            <span className="max-w-48 truncate">{ctx.coachName}</span>
          </Link>
          <ThemeToggle size="icon-lg" />
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-lg px-4 pb-28 pt-5">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}
