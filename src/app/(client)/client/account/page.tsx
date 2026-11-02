import type { Metadata } from "next";
import { DownloadIcon, LogOutIcon } from "lucide-react";
import { DeleteAccountForm } from "@/components/client/delete-account-form";
import { ChangePasswordForm, ProfileForm } from "@/components/shared/account-forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { aiClientSentence } from "@/lib/ai/disclosure";
import { logout } from "@/lib/actions/auth";
import { requireClient } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/au";

export const metadata: Metadata = { title: "Account" };
// Deleting an account removes every photo they have uploaded, one request at a time.
export const maxDuration = 60;

export default async function ClientAccountPage() {
  const ctx = await requireClient();
  const { profile, user } = ctx;

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>

      <Card>
        <CardHeader>
          <CardTitle>Your details</CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm fullName={profile.full_name} timezone={profile.timezone} email={user.email ?? profile.email} emailSummary={profile.email_summary} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>Choose a new password for signing in. If you&apos;ve forgotten it, log out and use &ldquo;Forgot password?&rdquo; on the login page.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How AI is used</CardTitle>
          <CardDescription>Your coach decides whether to use it. This is what it means for your information.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p>{aiClientSentence}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your coach</CardTitle>
          <CardDescription>{ctx.coachName}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {profile.consented_at ? <p>You agreed to how your information is used on {formatDateTime(profile.consented_at, profile.timezone)}.</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
          <CardDescription>Download everything you&apos;ve logged: weights, food, workouts, check-ins, messages and photos.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* A plain link, not <Link>: this is a file download from a route handler, not a page to navigate to. */}
          <Button asChild variant="outline" className="h-11">
            <a href="/client/account/export" download>
              <DownloadIcon aria-hidden /> Download my data
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete my account</CardTitle>
          <CardDescription>
            This permanently deletes your account and everything you&apos;ve logged, including your photos and messages, for you and for {ctx.coachName}. Download your data first if you want a copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountForm email={user.email ?? profile.email} />
        </CardContent>
      </Card>

      <form action={logout}>
        <Button type="submit" variant="outline" className="h-12 w-full text-base">
          <LogOutIcon aria-hidden /> Log out
        </Button>
      </form>
    </div>
  );
}
