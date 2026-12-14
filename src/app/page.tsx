import Link from "next/link";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { SetupNotice } from "@/components/shared/setup-notice";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { appName, demoMode, isSupabaseConfigured } from "@/lib/env";
import { cn } from "@/lib/utils";

const POINTS = [
  { title: "Less admin", body: "One inbox for every check-in, with the numbers, photos and trends next to the answers." },
  { title: "Spot churn early", body: "A daily ranking of who is slipping and why, so you reach out before they quit." },
  { title: "Built for Australia", body: "AUD, metric units, DD/MM/YYYY and Sydney time by default." },
];

export default async function Home() {
  if (isSupabaseConfigured()) {
    const user = await getCurrentUser();
    if (user) redirect(homeFor(user));
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <span className="text-lg font-semibold tracking-tight">{appName()}</span>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-10 px-4 pb-16 pt-8 sm:px-6">
        {isSupabaseConfigured() ? (
          <>
            <div className="grid gap-4">
              <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">The coaching platform that gives coaches their time back.</h1>
              <p className="max-w-xl text-lg text-muted-foreground">
                Programs, nutrition, check-ins and messaging for online coaches, with AI that works on your clients&apos; data and never speaks for you.
              </p>
              <div className="flex flex-wrap gap-3">
                {demoMode() ? (
                  <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5 text-base")}>
                    Try the demo
                  </Link>
                ) : (
                  <>
                    <Link href="/signup" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5 text-base")}>
                      Start coaching
                    </Link>
                    <Link href="/login" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-11 px-5 text-base")}>
                      Log in
                    </Link>
                  </>
                )}
              </div>
            </div>
            <ul className="grid gap-4 sm:grid-cols-3">
              {POINTS.map((p) => (
                <li key={p.title} className="rounded-xl border p-4">
                  <p className="font-medium">{p.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{p.body}</p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <SetupNotice />
        )}
      </main>
    </div>
  );
}
