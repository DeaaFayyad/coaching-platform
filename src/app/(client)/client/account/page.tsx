import type { Metadata } from "next";
import { LogOutIcon } from "lucide-react";
import { ProfileForm } from "@/components/shared/account-forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { logout } from "@/lib/actions/auth";
import { requireClient } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/au";

export const metadata: Metadata = { title: "Account" };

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
          <ProfileForm fullName={profile.full_name} timezone={profile.timezone} email={user.email ?? profile.email} />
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

      <form action={logout}>
        <Button type="submit" variant="outline" className="h-12 w-full text-base">
          <LogOutIcon aria-hidden /> Log out
        </Button>
      </form>
    </div>
  );
}
