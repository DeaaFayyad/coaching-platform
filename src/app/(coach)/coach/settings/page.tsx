import type { Metadata } from "next";
import Link from "next/link";
import { BrandingForm, ProfileForm } from "@/components/shared/account-forms";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCoach } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings" };

export default async function CoachSettingsPage() {
  const { profile, coach, user } = await requireCoach();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Your profile</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={profile.full_name} timezone={profile.timezone} email={user.email ?? profile.email} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Client-facing branding</CardTitle>
            <CardDescription>Your clients see your business name and colour throughout their app.</CardDescription>
          </CardHeader>
          <CardContent>
            <BrandingForm businessName={coach.business_name} brandColour={coach.brand_colour} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Plan and billing</CardTitle>
            <CardDescription>
              Billing isn&apos;t set up yet.{" "}
              <Link href="/coach/settings/billing" className="underline underline-offset-4">
                See details
              </Link>
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </>
  );
}
