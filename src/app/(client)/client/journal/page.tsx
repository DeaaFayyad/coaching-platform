import type { Metadata } from "next";
import { HelpNowButton } from "@/components/honest/help-now";
import { JournalComposer, JournalList, type EntryView } from "@/components/honest/journal";
import { PageBack } from "@/components/honest/page-back";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getReleaseView, listJournal } from "@/lib/data/honest";
import { todayIn } from "@/lib/format/au";
import { JOURNAL_THEMES, sealingExplanation, type JournalTheme } from "@/lib/honest/constants";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notes for my coach" };

export default async function JournalPage() {
  const ctx = await requireClient();
  const db = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const release = await getReleaseView(db, ctx.client.id, { today, timeZone: ctx.profile.timezone });
  const entries = await listJournal(db, ctx.client.id, release);
  const first = ctx.coachName.split(/\s+/)[0];

  const views: EntryView[] = entries.map((e) => ({ id: e.id, body: e.body, visibility: e.visibility, themes: e.themes.filter((t): t is JournalTheme => (JOURNAL_THEMES as readonly string[]).includes(t)), createdAt: e.createdAt, released: e.released ?? false }));

  return (
    <div className="grid gap-5">
      <PageBack href="/client" label="Today" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Notes for my coach</h1>
        <p className="text-sm text-muted-foreground">A place to say what happened, in your own words. {sealingExplanation(release.mode)}</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <JournalComposer coachName={ctx.coachName} release={release.mode} />
        </CardContent>
      </Card>

      <Card className="border-primary/30">
        <CardHeader>
          <CardTitle className="text-base">Need {first} right now?</CardTitle>
          <CardDescription>A note waits for your check-in. This doesn&apos;t: it goes to {first} straight away.</CardDescription>
        </CardHeader>
        <CardContent>
          <HelpNowButton coachName={ctx.coachName} className="h-12 w-full text-base" />
        </CardContent>
      </Card>

      <section aria-labelledby="your-notes" className="grid gap-3">
        <h2 id="your-notes" className="text-lg font-semibold">
          Your notes
        </h2>
        <JournalList entries={views} coachName={ctx.coachName} release={release.mode} />
      </section>
    </div>
  );
}
