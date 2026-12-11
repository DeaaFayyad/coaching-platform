import type { Metadata } from "next";
import { DownloadIcon, LogOutIcon } from "lucide-react";
import { DeleteAccountForm } from "@/components/client/delete-account-form";
import { ChangePasswordForm, ProfileForm } from "@/components/shared/account-forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { clockLabel, usualTrainingMinutes } from "@/lib/honest/training-time";
import { ReminderForm } from "@/components/honest/reminder-form";
import { aiClientSentence } from "@/lib/ai/disclosure";
import { videoClientSentence } from "@/lib/video/disclosure";
import { currentVideoMode } from "@/lib/video/provider";
import { getReleaseView } from "@/lib/data/honest";
import { sealingExplanation, SUPPORT } from "@/lib/honest/constants";
import { createClient } from "@/lib/supabase/server";
import { todayIn } from "@/lib/format/au";
import { logout } from "@/lib/actions/auth";
import { requireClient } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/au";

export const metadata: Metadata = { title: "Account" };
// Deleting an account removes every photo they have uploaded, one request at a time.
export const maxDuration = 60;

export default async function ClientAccountPage() {
  const ctx = await requireClient();
  const { profile, user } = ctx;
  const db = await createClient();
  const [release, prefs, recentSessions] = await Promise.all([
    getReleaseView(db, ctx.client.id, { today: todayIn(profile.timezone), timeZone: profile.timezone }),
    db.from("hub_preferences").select("quick_log_time, quick_log_nudges, training_time_nudge").eq("client_id", ctx.client.id).maybeSingle(),
    // Their own finished workouts, to say what their usual training time looks like (shown to them only).
    db.from("workout_sessions").select("started_at").eq("client_id", ctx.client.id).not("completed_at", "is", null).order("started_at", { ascending: false }).limit(20),
  ]);
  const usual = usualTrainingMinutes((recentSessions.data ?? []).map((s) => s.started_at), profile.timezone);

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
          <CardTitle>Notes, logs and support</CardTitle>
          <CardDescription>How what you write is shared, and what happens if you tell us something hard.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
            <li>{sealingExplanation(release.mode)}</li>
            <li>Anything you mark &ldquo;Just for me&rdquo; can&apos;t be read by your coach or by any AI tool.</li>
            <li>
              If what you write suggests you may be at risk, we show you support numbers right away ({SUPPORT.lifeline.name} {SUPPORT.lifeline.phone}, or {SUPPORT.emergency.phone}). If you shared it, your coach is told you may need a personal follow-up. If you kept it to yourself, they&apos;re not told unless you choose to tell them.
            </li>
            <li>&ldquo;I need help now&rdquo; goes to your coach straight away.</li>
            <li>This app is a coaching tool, not a crisis service.</li>
            <li>Your notes and logs are included when you download your data, and deleted when you delete your account.</li>
          </ul>
          <ReminderForm time={prefs.data?.quick_log_time ?? "19:30"} enabled={prefs.data?.quick_log_nudges ?? true} trainingNudge={prefs.data?.training_time_nudge ?? false} usualTime={usual === null ? null : clockLabel(usual)} />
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

      {currentVideoMode() === "mux" ? (
        <Card>
          <CardHeader>
            <CardTitle>Video and voice recordings</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            <p>{videoClientSentence}</p>
          </CardContent>
        </Card>
      ) : null}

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
