import { BookHeartIcon, ClipboardCheckIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { HelpNowButton } from "@/components/honest/help-now";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LOG_STATE_LABELS, type LogState } from "@/lib/honest/constants";

const link = "inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const outline = "inline-flex h-12 w-full items-center justify-center rounded-lg border border-border bg-background px-4 text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";
const quiet = "inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline";

/** Ten seconds in the evening. Once it is done the card says so, warmly, and stays out of the way. */
export function QuickLogCard({ today, coachName, secondary = false }: { today: { training: LogState | null; nutrition: LogState | null } | null; coachName: string; /** When another card holds the screen's one main button, this one is a quieter outline. */ secondary?: boolean }) {
  const first = coachName.split(/\s+/)[0];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardCheckIcon className="size-5 text-primary" aria-hidden /> {today ? "You've logged today" : "How did today go?"}
        </CardTitle>
        <CardDescription>
          {today
            ? [today.training ? `Training: ${LOG_STATE_LABELS[today.training].toLowerCase()}` : null, today.nutrition ? `Food: ${LOG_STATE_LABELS[today.nutrition].toLowerCase()}` : null].filter(Boolean).join(" · ")
            : `Ten seconds, and ${first} hears the real story, not just the highlights.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {today ? (
          <Link href="/client/log" className={quiet}>
            See or change it
          </Link>
        ) : (
          <Link href="/client/log" className={secondary ? outline : link}>
            Log today
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

/** Something to be proud of that the client has not looked at yet. Opens the hub; never a reminder of anything missed. */
export function NewMilestoneCard({ titles }: { titles: string[] }) {
  if (titles.length === 0) return null;
  return (
    <Card className="border-primary/40 bg-primary/5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SparklesIcon className="size-5 text-primary" aria-hidden /> {titles.length === 1 ? "A new milestone" : `${titles.length} new milestones`}
        </CardTitle>
        <CardDescription>{titles.slice(0, 2).join(" · ")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href="/client/progress" className={link}>
          See your progress
        </Link>
      </CardContent>
    </Card>
  );
}

/** Notes and the "help now" button, kept low on the page: always there, never in the way. */
export function SupportRow({ coachName }: { coachName: string }) {
  const first = coachName.split(/\s+/)[0];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BookHeartIcon className="size-5 text-primary" aria-hidden /> Notes and support
        </CardTitle>
        <CardDescription>Say what happened in your own words, or reach {first} right away if you need to.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <Link href="/client/journal" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
          Notes for my coach
        </Link>
        <HelpNowButton coachName={coachName} className="h-12 w-full text-base" />
      </CardContent>
    </Card>
  );
}
