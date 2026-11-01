import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const user = await getCurrentUser();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>{user ? "Pick something you haven't used elsewhere." : "This link has expired."}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {user ? (
          <ResetPasswordForm />
        ) : (
          <p className="text-sm">
            Reset links work once, in the browser you requested them from.{" "}
            <Link href="/forgot-password" className="underline underline-offset-4">
              Request a new link
            </Link>
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}
