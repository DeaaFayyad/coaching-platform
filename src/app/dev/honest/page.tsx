import { notFound } from "next/navigation";
import Link from "next/link";
import { ClientNotes } from "@/components/coach/client-notes";
import { HelpNowButton } from "@/components/honest/help-now";
import { JournalComposer, JournalList, type EntryView } from "@/components/honest/journal";
import { QuickLogForm, type DayLog } from "@/components/honest/quick-log-form";
import { SupportCard } from "@/components/honest/support-card";
import { NewMilestoneCard, QuickLogCard, SupportRow } from "@/components/honest/today-cards";
import { WeekSummaryCard } from "@/components/honest/week-summary-card";
import { weekSummaryLines } from "@/lib/honest/week-summary";
import { ShareRecap } from "@/components/recaps/share-recap";
import type { RecapStats } from "@/lib/recaps/stats";
import { WeekPreview } from "./week-preview";

const VIEWS = ["today", "log", "journal", "support", "checkin", "coach", "week", "recap"] as const;
type View = (typeof VIEWS)[number];

const ENTRIES: EntryView[] = [
  { id: "e1", body: "Skipped Thursday's session after a long day, and ate takeaway Friday. Felt guilty but I think it's fine.", visibility: "coach", themes: ["stress"], createdAt: "2026-11-04T01:10:00Z", released: false },
  { id: "e2", body: "Honestly dreading the weigh-in this week.", visibility: "private", themes: [], createdAt: "2026-11-03T10:30:00Z", released: false },
  { id: "e3", body: "Knee felt tight on squats, eased off.", visibility: "coach", themes: ["injury"], createdAt: "2026-10-26T09:00:00Z", released: true },
];
const RECAP: RecapStats = {
  dayNumber: 30, periodStart: "2026-08-03", periodEnd: "2026-09-01", sessions: 13, kgLifted: 38500, totalSessions: 13, totalKgLifted: 38500, weeksWithCoach: 5, checkIns: 4,
  lift: { name: "Back Squat, estimated 1 rep max", thenKg: 52, nowKg: 58.5, deltaKg: 6.5 }, prs: [{ name: "Back Squat", on: "2026-08-20" }], milestones: ["Your 10th workout", "A new squat PB"],
  goodWeeks: 4, weeksInPeriod: 4, weight: { thenKg: 81.2, nowKg: 79.8, deltaKg: -1.4 }, hasPhotos: false,
};
const SAVED: Record<string, DayLog> = { "2026-11-03": { id: "q", training: "off", nutrition: "mostly", reasons: ["stress", "poor_sleep"], note: "Long day, no energy", visibility: "coach", locked: false } };

/**
 * A look at the Honest check-ins screens with made-up data, for checking the design without a database. Off unless
 * ENABLE_DEV_PREVIEWS=1, and a 404 in a production build. Buttons that save will say you are not signed in.
 */
export default async function HonestPreview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  const q = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(q.view ?? "") ? (q.view as View) : "today";
  return (
    <main className="mx-auto grid max-w-lg gap-5 px-4 py-6">
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Preview options">
        {VIEWS.map((v) => (
          <Link key={v} href={`/dev/honest?view=${v}`} className={`rounded border px-2 py-1 ${v === view ? "bg-primary text-primary-foreground" : ""}`}>
            {v}
          </Link>
        ))}
      </nav>
      {view === "today" ? (
        <>
          <NewMilestoneCard titles={["Your 25th workout", "A new squat personal best"]} />
          <QuickLogCard today={null} coachName="Jordan Hayes" />
          <QuickLogCard today={{ training: "off", nutrition: "mostly" }} coachName="Jordan Hayes" />
          <SupportRow coachName="Jordan Hayes" />
        </>
      ) : null}
      {view === "log" ? <QuickLogForm today="2026-11-04" yesterday="2026-11-03" saved={SAVED} coachName="Jordan Hayes" release="at_check_in" /> : null}
      {view === "journal" ? (
        <>
          <JournalComposer coachName="Jordan Hayes" release="at_check_in" />
          <JournalList entries={ENTRIES} coachName="Jordan Hayes" release="at_check_in" />
        </>
      ) : null}
      {view === "support" ? (
        <>
          <SupportCard level="crisis" coachName="Jordan Hayes" offer={{ source: "journal", id: "e2" }} />
          <SupportCard level="eating" coachName="Jordan Hayes" />
          <HelpNowButton coachName="Jordan Hayes" />
        </>
      ) : null}
      {view === "checkin" ? (
        <WeekSummaryCard
          coachName="Jordan Hayes"
          lines={weekSummaryLines({
            sessionsDone: 3,
            sessionsPlanned: 4,
            foodDaysLogged: 5,
            daysSoFar: 5,
            weightAverageKg: 77.04,
            quickLogs: [
              { date: "2026-11-03", training: "off", nutrition: "mostly", reasons: ["stress", "poor_sleep"] },
              { date: "2026-11-04", training: "on_plan", nutrition: "on_plan", reasons: [] },
            ],
          })}
        />
      ) : null}
      {view === "week" ? <WeekPreview /> : null}
      {view === "recap" ? (
        <ShareRecap recapId="00000000-0000-4000-8000-000000000001" stats={RECAP} caption="30 days in with Jordan: 13 workouts and 38,500 kg lifted, and your back squat is up 6.5 kg. Showing up week after week." brand={{ name: "Hayes Performance Coaching", colour: "#0f766e", logoUrl: null }} firstName="Mia" photoPair={null} coachName="Jordan Hayes" />
      ) : null}
      {view === "coach" ? (
        <ClientNotes
          firstName="Mia"
          release="at_check_in"
          today="2026-11-04"
          activity={{ daysLogged: 5, lastLoggedOn: "2026-11-04" }}
          journal={[{ id: "e1", body: ENTRIES[0].body, visibility: "coach", themes: ["stress"], createdAt: ENTRIES[0].createdAt }]}
          quickLogs={[{ id: "q", date: "2026-11-03", training: "off", nutrition: "mostly", reasons: ["stress", "poor_sleep"], note: "Long day, no energy", visibility: "coach", createdAt: "2026-11-03T10:00:00Z" }]}
        />
      ) : null}
    </main>
  );
}
