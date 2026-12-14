import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/auth-forms";
import { DemoButtons } from "@/components/auth/demo-buttons";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { demoMode, isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string; deleted?: string }> }) {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user));

  if (demoMode()) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Try the demo</CardTitle>
          <CardDescription>No account or password needed. The people and their data are made up.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <DemoButtons />
          <p className="text-sm text-muted-foreground">
            Everyone shares these two accounts, so anything you type or record can be seen by other visitors until the demo is reset. Please don&apos;t
            enter real information.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { next, notice, deleted } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Log in</CardTitle>
        <CardDescription>Welcome back.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {deleted === "1" ? (
          <Alert>
            <AlertDescription>Your account and all your data have been deleted.</AlertDescription>
          </Alert>
        ) : null}
        {notice === "link" ? (
          <Alert>
            <AlertDescription>That link has expired or was opened in a different browser. If you already confirmed your email, just log in.</AlertDescription>
          </Alert>
        ) : null}
        <LoginForm next={next} />
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <Link href="/forgot-password" className="underline-offset-4 hover:underline">
            Forgot password?
          </Link>
          <Link href="/signup" className="underline-offset-4 hover:underline">
            I&apos;m a coach: create an account
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
