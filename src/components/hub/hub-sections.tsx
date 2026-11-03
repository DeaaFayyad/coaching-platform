import { plural } from "@/lib/format/plural";
import Link from "next/link";
import { CheckCircle2Icon, CircleDashedIcon, SparklesIcon } from "lucide-react";
import { HubSetupDialog } from "@/components/hub/hub-setup";
import { PinNoteForm } from "@/components/hub/pin-note-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HubData } from "@/lib/data/hub";
import { formatDMY } from "@/lib/format/au";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

function Bar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** "Week 14 with Jordan", the main goal, and a thin bar toward the next checkpoint. */
export function JourneyHeader({ d }: { d: HubData }) {
  const next = d.journey.next;
  return (
    <header className="grid gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Week {d.journey.weekNumber} {d.viewer === "client" ? `with ${d.coachName.split(/\s+/)[0]}` : `for ${d.firstName}`}
          </h1>
          <p className="text-sm text-muted-foreground">{d.prefs.mainGoal ? `Goal: ${d.prefs.mainGoal}` : d.viewer === "client" ? "Set a goal to put it at the top of this page." : "No goal set yet."}</p>
        </div>
        <HubSetupDialog clientId={d.viewer === "coach" ? d.clientId : undefined} goal={d.prefs.mainGoal} metrics={d.prefs.headline} label={d.viewer === "client" ? "Customise" : "Set goal and focus"} />
      </div>
      <Bar value={d.journey.progress} label={next ? `Progress toward ${next.label}` : "Progress toward your next 30 days"} />
      <p className="text-xs text-muted-foreground">
        {next ? `${next.label} is on ${formatDMY(next.date)}` : `${plural(d.journey.dayNumber, "day")} in`}
      </p>
    </header>
  );
}

export function WinsCard({ d }: { d: HubData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SparklesIcon className="size-5 text-primary" aria-hidden /> Wins this week
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3">
          {d.wins.map((w) => (
            <li key={w.title} className="grid gap-0.5">
              <span className="font-medium">{w.title}</span>
              <span className="text-sm text-muted-foreground">{w.detail}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function NextMilestoneCard({ d }: { d: HubData }) {
  if (d.next.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Next up</CardTitle>
        <CardDescription>The closest things on the horizon.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-4">
          {d.next.map((n) => (
            <li key={n.key} className="grid gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{n.title}</span>
                <span className="text-sm text-muted-foreground">{n.unit === "step" ? "one step" : `${nf.format(n.remaining)} ${n.unit.replace(" to go", "")} to go`}</span>
              </div>
              {n.unit !== "step" ? <Bar value={n.progress} label={`${n.title}: ${Math.round(n.progress * 100)}% of the way`} /> : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** The coach's pinned note. The coach also sees where to write one. */
export function CoachNoteCard({ d }: { d: HubData }) {
  if (!d.note && d.viewer === "client") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{d.viewer === "client" ? `A note from ${d.coachName.split(/\s+/)[0]}` : "Note on their page"}</CardTitle>
        {d.note ? <CardDescription>{formatDMY(d.note.createdAt.slice(0, 10))}</CardDescription> : null}
      </CardHeader>
      <CardContent className="grid gap-4">
        {d.note ? <p className="text-base">{d.note.body}</p> : <p className="text-sm text-muted-foreground">No note yet.</p>}
        {d.viewer === "coach" ? <PinNoteForm clientId={d.clientId} firstName={d.firstName} /> : null}
      </CardContent>
    </Card>
  );
}

export function TimelineSection({ d }: { d: HubData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>The journey</CardTitle>
        <CardDescription>
          The first 90 days are the ones that set the pattern.
          {d.viewer === "client" && d.recaps.length > 0 ? (
            <>
              {" "}
              <Link href="/client/recaps" className="underline underline-offset-4">
                All my recaps
              </Link>
            </>
          ) : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3">
          {d.journey.checkpoints.map((c) => (
            <li key={c.key} className="flex items-center gap-3">
              {c.reached ? <CheckCircle2Icon className="size-5 shrink-0 text-primary" aria-hidden /> : <CircleDashedIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="flex-1 font-medium">
                <span className="sr-only">{c.reached ? "Reached: " : "Coming up: "}</span>
                {c.label}
                {d.viewer === "client" && d.recaps.find((r) => `day${r.dayNumber}` === c.key) ? (
                  <Link href={`/client/recaps/${d.recaps.find((r) => `day${r.dayNumber}` === c.key)?.id}`} className="ml-2 text-sm font-normal underline underline-offset-4">
                    See your recap
                  </Link>
                ) : null}
              </span>
              <span className="text-sm text-muted-foreground">
                {formatDMY(c.date)}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** For a client who has been away a while. A warm door, never a count of what was missed. */
export function WelcomeBack({ d }: { d: HubData }) {
  if (d.viewer === "coach") {
    return <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">{d.firstName} hasn&apos;t trained for a little while. They see a &ldquo;welcome back&rdquo; note, not a streak.</p>;
  }
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="grid gap-1 pt-4">
        <p className="text-lg font-semibold">Welcome back, {d.firstName}.</p>
        <p className="text-sm text-muted-foreground">Whenever you&apos;re ready, one session is all it takes. Everything you&apos;ve done is still here: {plural(d.counters.totalSessions, "workout")} and {nf.format(d.counters.totalKgLifted)} kg lifted so far.</p>
      </CardContent>
    </Card>
  );
}
