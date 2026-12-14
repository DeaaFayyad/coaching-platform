import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth/auth-forms";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser, homeFor } from "@/lib/auth/session";
import { demoMode, isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Create your coaching account" };

export default async function SignupPage() {
  // Accounts and passwords are fixed in the public demo.
  if (demoMode()) redirect("/login");
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Create your coaching account</CardTitle>
        <CardDescription>For coaches and personal trainers. Clients join by invitation from their coach.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SignupForm />
        <p className="text-sm">
          Already have an account?{" "}
          <Link href="/login" className="underline underline-offset-4">
            Log in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
