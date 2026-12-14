import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StandInAiProvider } from "@/components/ai/stand-in";
import { DemoBanner } from "@/components/shared/demo-banner";
import { appName, demoMode } from "@/lib/env";
import "./globals.css";
import { ConfirmProvider } from "@/components/shared/confirm";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  // Only a few screens use monospace; preloading it on every page just earns an "unused preload" warning.
  preload: false,
});

// Every page depends on the signed-in user (and on env that may differ between build and run time),
// so nothing is prerendered: a build made before Supabase is configured must not bake in stale redirects.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: appName(), template: `%s · ${appName()}` },
  description: "Coaching platform for online fitness coaches and personal trainers.",
  robots: { index: false, follow: false },
  applicationName: appName(),
  appleWebApp: { capable: true, title: appName(), statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The proxy makes a fresh nonce per request for the Content Security Policy; the theme script needs it to run.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en-AU" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ThemeProvider nonce={nonce}>
          {demoMode() ? <DemoBanner /> : null}
          <StandInAiProvider on={demoMode() || process.env.AI_PROVIDER === "mock"}>
            <ConfirmProvider>
              <TooltipProvider>{children}</TooltipProvider>
            </ConfirmProvider>
          </StandInAiProvider>
          <Toaster position="top-center" />
          <RegisterServiceWorker />
        </ThemeProvider>
      </body>
    </html>
  );
}
