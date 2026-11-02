import { UserIcon } from "lucide-react";
import Link from "next/link";
import { BottomNav } from "@/components/client/bottom-nav";
import { TrackOnce } from "@/components/hub/track-once";
import { NotificationBell } from "@/components/shared/notification-bell";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { readableOn, safeBrand } from "@/lib/brand/contrast";
import { logoPublicUrl } from "@/lib/brand/logo";
import { requireClient } from "@/lib/auth/session";
import { unreadMessageCount } from "@/lib/data/messages";
import { listNotifications } from "@/lib/data/notifications";
import { createClient } from "@/lib/supabase/server";

/**
 * Client shell: mobile-first, single column, bottom tab bar. The coach's brand colour is applied by
 * overriding the theme's primary colour, with text colour picked for contrast (white-label, D-041).
 */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireClient();
  const supabase = await createClient();
  const [notifications, chatUnread] = await Promise.all([listNotifications(supabase), unreadMessageCount(supabase, "client")]);
  const brand = safeBrand(ctx.coach.brand_colour);
  const logoUrl = logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, ctx.coach.logo_path);
  // A short name for the narrow header; the full name stays available on hover/long-press and to screen readers.
  const headerName = ctx.coach.short_name || ctx.coachName;
  const style = { "--primary": brand, "--primary-foreground": readableOn(brand), "--ring": brand } as React.CSSProperties;

  return (
    <div style={style} className="min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Link href="/client" className="flex min-w-0 items-center gap-2 font-semibold tracking-tight" title={ctx.coachName}>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- a small public image from the project's own bucket; next/image adds nothing here
              <img src={logoUrl} alt="" className="size-8 shrink-0 rounded-lg bg-white object-contain" width={32} height={32} />
            ) : (
              <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">
                {headerName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="line-clamp-2 min-w-0 text-sm leading-tight">{headerName}</span>
            {headerName !== ctx.coachName ? <span className="sr-only">{ctx.coachName}</span> : null}
          </Link>
          <div className="flex items-center">
            <NotificationBell userId={ctx.user.id} items={notifications.items} unread={notifications.unread} size="icon-lg" />
            <Button asChild variant="ghost" size="icon-lg">
              <Link href="/client/account" aria-label="Account">
                <UserIcon aria-hidden />
              </Link>
            </Button>
            <ThemeToggle size="icon-lg" />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-lg px-4 pb-28 pt-5">
        <TrackOnce name="app_opened" />
        {children}
      </main>
      <BottomNav chatUnread={chatUnread} />
    </div>
  );
}
