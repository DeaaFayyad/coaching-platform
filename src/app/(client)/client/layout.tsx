import { headers } from "next/headers";
import { UserIcon } from "lucide-react";
import Link from "next/link";
import { BottomNav } from "@/components/client/bottom-nav";
import { TrackOnce } from "@/components/hub/track-once";
import { NotificationBell } from "@/components/shared/notification-bell";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { logoPublicUrl } from "@/lib/brand/logo";
import { BrandScope } from "@/components/ds/brand-scope";
import { ThemeProvider } from "@/components/theme-provider";
import { requireClient } from "@/lib/auth/session";
import { unreadMessageCount } from "@/lib/data/messages";
import { listNotifications } from "@/lib/data/notifications";
import { createClient } from "@/lib/supabase/server";

/**
 * Client shell: mobile-first, single column, bottom tab bar. The coach's brand colour becomes colour roles that are readable
 * in both themes (white-label, D-041; lib/brand/roles.ts). The client app starts in the dark theme until they choose.
 */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // Row-level security scopes both to the signed-in client, so they run alongside the sign-in lookup, not after it.
  const [ctx, notifications, chatUnread] = await Promise.all([requireClient(), listNotifications(supabase), unreadMessageCount(supabase, "client")]);
  const logoUrl = logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, ctx.coach.logo_path);
  // A short name for the narrow header; the full name stays available on hover/long-press and to screen readers.
  const headerName = ctx.coach.short_name || ctx.coachName;
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <ThemeProvider defaultTheme="dark" nonce={nonce}>
      <BrandScope colour={ctx.coach.brand_colour} className="min-h-dvh bg-background md:bg-muted/40">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur md:bg-muted/70" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4 md:max-w-xl md:px-6">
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
        <main id="main" className="mx-auto w-full max-w-lg px-4 pb-28 pt-5 md:max-w-xl md:px-6">
          <TrackOnce name="app_opened" />
          {children}
        </main>
        <BottomNav chatUnread={chatUnread} />
      </BrandScope>
    </ThemeProvider>
  );
}
