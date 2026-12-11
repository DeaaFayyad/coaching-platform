import type { Metadata } from "next";
import Link from "next/link";
import { AiSettingsForm } from "@/components/ai/ai-settings-form";
import { BrandingForm, ChangePasswordForm, ProfileForm } from "@/components/shared/account-forms";
import { JournalReleaseForm } from "@/components/coach/journal-release-form";
import { PageHeader } from "@/components/shared/page-header";
import { VideoSettings } from "@/components/coach/video-settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { aiConfig } from "@/lib/ai/config";
import { USD_TO_AUD } from "@/lib/ai/pricing";
import { getAiSettings } from "@/lib/ai/runtime";
import { usageSummary } from "@/lib/ai/usage";
import { requireCoach } from "@/lib/auth/session";
import { logoPublicUrl } from "@/lib/brand/logo";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default async function CoachSettingsPage() {
  const { profile, coach, user } = await requireCoach();
  const db = await createClient();
  const [ai, usage] = await Promise.all([getAiSettings(db, coach.id), usageSummary(db, coach.id)]);
  const config = aiConfig();
  const { data: release } = await db.from("coach_settings").select("journal_release").eq("coach_id", coach.id).maybeSingle();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Your profile</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={profile.full_name} timezone={profile.timezone} email={user.email ?? profile.email} emailSummary={profile.email_summary} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Password</CardTitle>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Client-facing branding</CardTitle>
            <CardDescription>Your clients see your business name and colour throughout their app.</CardDescription>
          </CardHeader>
          <CardContent>
            <BrandingForm businessName={coach.business_name} shortName={coach.short_name} brandColour={coach.brand_colour} logoUrl={logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, coach.logo_path)} coachId={coach.id} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Honest check-ins</CardTitle>
            <CardDescription>Clients can log how each day went and write notes for you. Here is how that works, and what they are told.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <JournalReleaseForm current={release?.journal_release === "immediately" ? "immediately" : "at_check_in"} />
            <div className="grid gap-2 rounded-xl bg-muted/50 p-3 text-sm">
              <p className="font-medium">What your clients are told</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Anything marked &ldquo;Just for me&rdquo; can&apos;t be read by you or by any AI tool, whichever option you choose.</li>
                <li>If what they write suggests they may be at risk (self-harm, an eating disorder, or punishing themselves over food), they are shown support numbers straight away: Lifeline 13 11 14 and 000.</li>
                <li>If they shared it with you, you get a &ldquo;needs a personal follow-up&rdquo; alert, with no detail in the alert itself. If they kept it to themselves, you aren&apos;t told, but they are offered a one-tap way to let you know they could use a conversation.</li>
                <li>&ldquo;I need help now&rdquo; goes to you straight away and doesn&apos;t wait for a check-in.</li>
                <li>This app is a coaching tool, not a crisis service, and says so.</li>
              </ul>
            </div>
          </CardContent>
        </Card>

        <VideoSettings coachId={coach.id} />

        <Card>
          <CardHeader>
            <CardTitle>AI assistant</CardTitle>
            <CardDescription>Optional. Off until you switch it on, and the app works fully without it.</CardDescription>
          </CardHeader>
          <CardContent>
            <AiSettingsForm
              view={{
                enabled: ai.enabled,
                disclosed: ai.disclosedAt !== null,
                digestsEnabled: ai.digestsEnabled,
                limits: ai.limits,
                ceilings: config.ceilings,
                provider: config.provider,
                configured: config.configured,
                model: config.models.main,
                usage: { requests: usage.requestsThisMonth, tokens: usage.tokensThisMonth, costAud: usage.costUsdThisMonth * USD_TO_AUD },
              }}
            />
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
