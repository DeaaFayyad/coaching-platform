import { aiClientSentence } from "@/lib/ai/disclosure";
import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInviteForm } from "@/components/auth/auth-forms";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { readableOn, safeBrand } from "@/lib/brand/contrast";
import { appName, demoMode, isSupabaseConfigured } from "@/lib/env";
import { lookupInvite } from "@/lib/invites/lookup";
import { videoClientSentence } from "@/lib/video/disclosure";
import { currentVideoMode } from "@/lib/video/provider";

export const metadata: Metadata = { title: "Accept your invitation" };

const PROBLEMS = {
  accepted: "This invitation has already been used. Try logging in instead.",
  revoked: "This invitation was cancelled. Ask your coach to send a new one.",
  expired: "This invitation has expired. Ask your coach to send a new one.",
  unknown: "We couldn't find that invitation. Check you've used the full link, or ask your coach to send a new one.",
} as const;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  if (demoMode()) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Invitations are switched off in the demo</CardTitle>
          <CardDescription>Nobody new can join this demo.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/login" className="text-sm underline underline-offset-4">
            Try the demo
          </Link>
        </CardContent>
      </Card>
    );
  }
  const { token } = await params;
  const invite = await lookupInvite(token);

  if (invite.state !== "pending") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Invitation unavailable</CardTitle>
          <CardDescription>{PROBLEMS[invite.state]}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/login" className="text-sm underline underline-offset-4">
            Go to log in
          </Link>
        </CardContent>
      </Card>
    );
  }

  const brand = safeBrand(invite.brandColour);
  const video = currentVideoMode() === "mux";
  const style = { "--primary": brand, "--primary-foreground": readableOn(brand) } as React.CSSProperties;

  return (
    <div style={style}>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Welcome{invite.clientFirstName ? `, ${invite.clientFirstName}` : ""}</CardTitle>
          <CardDescription>
            {invite.coachName} has invited you to train with them on {appName()}.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <section aria-labelledby="privacy-heading" className="rounded-lg bg-muted p-4 text-sm">
            <h2 id="privacy-heading" className="mb-2 font-medium">
              How your information is used
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
              <li>Your coach sees what you log: workouts, food, weight, photos, check-ins and messages. Other clients never do.</li>
              <li>We collect only what coaching needs. Photos and measurements are optional.</li>
              <li>Your data is stored in Australia (Sydney){video ? ", apart from video and voice recordings (below)" : ""}. Emails never contain your health information.</li>
              {video ? <li>{videoClientSentence}</li> : null}
              <li>You can log how each day went and write notes for your coach. They read what you share once you send your check-in, or sooner if they have chosen that (the app always tells you which). Anything you mark &ldquo;Just for me&rdquo; is never visible to your coach or to any AI tool.</li>
              <li>If something you write suggests you may be at risk, such as thoughts of harming yourself or punishing yourself over food, we show you support numbers straight away (Lifeline 13 11 14, or 000). If you shared it with your coach, they are told you may need a personal follow-up. If you kept it to yourself, they are not told unless you choose to tell them. This app is a coaching tool, not a crisis service.</li>
              <li>{aiClientSentence}</li>
              <li>You can export or delete all your data at any time from your account page.</li>
            </ul>
          </section>
          <AcceptInviteForm token={token} />
        </CardContent>
      </Card>
    </div>
  );
}
