import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInviteForm } from "@/components/auth/auth-forms";
import { SetupNotice } from "@/components/shared/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { readableOn, safeBrand } from "@/lib/brand/contrast";
import { appName, isSupabaseConfigured } from "@/lib/env";
import { lookupInvite } from "@/lib/invites/lookup";

export const metadata: Metadata = { title: "Accept your invitation" };

const PROBLEMS = {
  accepted: "This invitation has already been used. Try logging in instead.",
  revoked: "This invitation was cancelled. Ask your coach to send a new one.",
  expired: "This invitation has expired. Ask your coach to send a new one.",
  unknown: "We couldn't find that invitation. Check you've used the full link, or ask your coach to send a new one.",
} as const;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  if (!isSupabaseConfigured()) return <SetupNotice />;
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
              <li>Your data is stored in Australia (Sydney). Emails never contain your health information.</li>
              <li>
                Your coach may use AI tools to summarise your check-ins and draft replies for <em>them</em> to review. To do that, your first name, your numbers and the text you write may be sent to Anthropic, which processes it outside Australia. Never your email, photos or surname. AI never messages you by itself or gives medical advice, and you can ask your coach to switch it off for you.
              </li>
              <li>You can export or delete all your data at any time from your account page.</li>
            </ul>
          </section>
          <AcceptInviteForm token={token} />
        </CardContent>
      </Card>
    </div>
  );
}
