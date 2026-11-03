import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, MessageSquareIcon } from "lucide-react";
import { StatusBadge } from "@/components/coach/client-badges";
import { ClientPrivateForm } from "@/components/coach/client-forms";
import { ClientWeekStory } from "@/components/coach/client-week-story";
import { RequestRows } from "@/components/coach/requests/request-rows";
import { RequestButton } from "@/components/coach/requests/request-sheet";
import { Hub } from "@/components/hub/hub";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CoachRequestItem } from "@/lib/data/requests";
import { previewHub } from "@/lib/stats/preview-fixture";
import { cn } from "@/lib/utils";

const TABS = ["Overview", "Training", "Nutrition", "Progress", "Habits", "Check-ins", "Requests"];
const REQUESTS: CoachRequestItem[] = [
  { id: "1", clientId: "c1", clientName: "Mia Chen", type: "form_check_video", title: "Squat form video", status: "submitted", createdAt: "2026-10-30T00:00:00Z", updatedAt: "2026-11-02T00:00:00Z", dueKind: "no_rush", dueOn: null, exerciseLabel: "Squat", submittedAt: "2026-11-02T01:00:00Z", cantCount: 0, lastReason: null },
  { id: "2", clientId: "c1", clientName: "Mia Chen", type: "weigh_in", title: "Weekly weigh-in", status: "open", createdAt: "2026-10-28T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", dueKind: "no_rush", dueOn: null, exerciseLabel: "", submittedAt: null, cantCount: 0, lastReason: null },
];

/** The coach's client page layout (sticky name and tabs, main column, right rail for the week brief, requests and private notes) with made-up data. */
export default function ClientPagePreview() {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  return (
    <main className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <div className="grid gap-6">
        <div className="sticky top-0 z-20 -mx-4 -mt-4 grid gap-3 bg-background/95 px-4 pt-4 backdrop-blur sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
          <div>
            <Link href="/coach/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
              <ArrowLeftIcon className="size-4" aria-hidden /> Clients
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">Mia Chen</h1>
              <StatusBadge status="active" />
              <span className="ml-auto flex items-center gap-2">
                <RequestButton clientId="c1" />
                <Button asChild variant="outline" size="sm">
                  <Link href="/coach/messages">
                    <MessageSquareIcon aria-hidden /> Message
                  </Link>
                </Button>
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">mia.demo@example.com · started 06/10/2026</p>
          </div>
          <nav aria-label="Client sections" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
            {TABS.map((t, i) => (
              <Link key={t} href="/dev/client-page" aria-current={i === 0 ? "page" : undefined} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", i === 0 ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>
                {t}
              </Link>
            ))}
          </nav>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
          <div className="grid min-w-0 gap-6">
            <Hub d={previewHub("steady", "coach")} basePath="/dev/client-page" />
          </div>
          <aside aria-label="Brief, requests and notes" className="grid content-start gap-4 lg:sticky lg:top-28">
            <ClientWeekStory checkInId="x" firstName="Mia" week={{ patterns: ["Trained 3 of 4 planned days", "Protein on target 5 days"], worth: ["Said sleep was fine, but logged 5 hours twice"], daysLogged: 6, ai: { available: false, message: "AI is off in this preview." } }} />
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Requests</CardTitle>
                  <RequestButton clientId="c1" label="New" />
                </div>
                <CardDescription>What you&apos;ve asked this client for.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                <RequestRows items={REQUESTS} showClient={false} />
                <Link href="/dev/client-page" className="w-fit text-sm font-medium underline-offset-4 hover:underline">
                  Everything sent to Mia
                </Link>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Private notes</CardTitle>
                <CardDescription>Visible only to you.</CardDescription>
              </CardHeader>
              <CardContent>
                <ClientPrivateForm clientId="c1" notes="Prefers morning sessions. Left knee tight after squats." tags={["morning", "knee"]} renewalDate={null} aiExcluded={false} />
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </main>
  );
}
