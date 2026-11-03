import { plural } from "@/lib/format/plural";
import Link from "next/link";
import { AlertTriangleIcon, CalendarClockIcon, InboxIcon, MessageSquareIcon, UsersIcon } from "lucide-react";
import { AiLabel } from "@/components/ai/ai-bits";
import { ExplainRiskButton } from "@/components/ai/explain-risk-button";
import { AddClientDialog } from "@/components/coach/add-client-dialog";
import { CelebrateCard } from "@/components/coach/celebrate-card";
import { StatTile } from "@/components/ds/stat-tile";
import { RecapsDueCard } from "@/components/coach/recaps-due-card";
import { FlagBadge } from "@/components/coach/review-badge";
import { ThemeTags } from "@/components/coach/theme-tags";
import { RiskBadge } from "@/components/coach/risk-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TodayDashboard } from "@/lib/data/dashboard";
import { formatDMY, formatDateTime } from "@/lib/format/au";


const link = "font-medium underline-offset-4 hover:underline";


/** Says who the list leaves out, so "9 active" and "7 listed" never look like a mistake. */
export function RiskCoverageNote({ coverage }: { coverage: TodayDashboard["riskCoverage"] }) {
  const parts = [
    coverage.onTrack > 0 ? `${plural(coverage.onTrack, "client is", "clients are")} on track (scoring under 25)` : null,
    coverage.notShown > 0 ? `${plural(coverage.notShown, "more needs", "more need")} a look but ${coverage.notShown === 1 ? "isn't" : "aren't"} shown here` : null,
    coverage.notJoined > 0 ? `${plural(coverage.notJoined, "client has", "clients have")} been invited but not joined yet, so there is nothing to score` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  return <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Not listed: {parts.join("; ")}. A new client is scored once they have a few days of history.</p>;
}

/** The coach's Today screen. Pure: everything it shows comes in as props, so it can be previewed and tested without a database. */
export function TodayDashboardView({ d, today, fullName, timeZone }: { d: TodayDashboard; today: string; fullName: string; timeZone: string }) {
  const unreadTotal = d.unread.reduce((n, u) => n + u.count, 0);

  const stats = [
    { label: "Check-ins to review", value: d.counts.new, href: "/coach/inbox?filter=new", icon: InboxIcon },
    { label: "Needs follow-up", value: d.counts.followUp, href: "/coach/inbox?filter=follow_up", icon: AlertTriangleIcon },
    { label: "Unread messages", value: unreadTotal, href: "/coach/messages", icon: MessageSquareIcon },
    { label: "Active clients", value: d.activeClients, href: "/coach/clients", icon: UsersIcon },
  ];

  return (
    <>
      <PageHeader title="Today" description={`${formatDMY(today)} · ${fullName}`} actions={<AddClientDialog />} />

      {d.activeClients === 0 && d.atRisk.length === 0 && d.attention.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="Add your first client"
          description="Invite a client by email. They set a password from the link, and everything they log shows up here."
          action={<AddClientDialog label="Add your first client" />}
        />
      ) : (
        <div className="grid gap-6">
          {d.attention.length > 0 ? (
            <Card className="border-destructive/50 bg-destructive/5" role="region" aria-label="Needs your personal attention">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-destructive">
                  <AlertTriangleIcon className="size-5" aria-hidden /> Needs your personal attention
                </CardTitle>
                <CardDescription>Picked up automatically from what clients wrote. Please follow these up yourself; the app doesn&apos;t give advice on them.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {d.attention.slice(0, 6).map((f) => (
                    <li key={f.id} className="grid gap-1.5 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link href={`/coach/clients/${f.clientId}`} className={link}>
                            {f.clientName}
                          </Link>
                          <FlagBadge category={f.category} via={f.via} />
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">{formatDateTime(f.createdAt, timeZone)}</span>
                          <Button asChild size="sm" variant="outline">
                            <Link href={f.context.href}>{f.context.openLabel}</Link>
                          </Button>
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{f.context.where}</p>
                      {f.via === "ai" ? (
                        <p className="text-sm">
                          <span className="font-medium">Why the AI flagged it:</span> {f.context.aiReason ?? "it didn't keep a reason for this one. Open the check-in and run the brief again to see why."}
                        </p>
                      ) : null}
                      {f.context.excerpt ? (
                        <blockquote className="border-l-2 pl-3 text-sm">
                          {f.context.excerpt.before}
                          {f.context.excerpt.match ? <mark className="rounded bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-400/30">{f.context.excerpt.match}</mark> : null}
                          {f.context.excerpt.after}
                        </blockquote>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {d.digestDrafts > 0 ? (
            <Link href="/coach/digests" className="flex items-center justify-between gap-2 rounded-xl border bg-primary/5 p-3 text-sm outline-none hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50">
              <span>
                <strong>{d.digestDrafts}</strong> weekly {d.digestDrafts === 1 ? "summary is" : "summaries are"} ready for you to review and send.
              </span>
              <span className="font-medium underline underline-offset-4">Review</span>
            </Link>
          ) : null}

          <CelebrateCard items={d.celebrate} aiAvailable={d.ai.available} />
          <RecapsDueCard items={d.recapsDue} aiAvailable={d.ai.available} />

          {d.earlyJourney.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">New clients to nudge</CardTitle>
                <CardDescription>In their first 30 days, and something that usually happens by now hasn&apos;t. A friendly message early makes a big difference.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {d.earlyJourney.map((c) => (
                    <li key={c.clientId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>
                        <Link href={`/coach/clients/${c.clientId}`} className={link}>
                          {c.name}
                        </Link>{" "}
                        <span className="text-muted-foreground">
                          · day {c.daysIn}: {c.missing.join(", ")}
                        </span>
                      </span>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/coach/messages?client=${c.clientId}`}>Message</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="At a glance">
            {stats.map((s) => (
              <li key={s.label}>
                <StatTile label={s.label} value={s.value} icon={s.icon} href={s.href} />
              </li>
            ))}
          </ul>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Clients to look at</CardTitle>
                <CardDescription>Ranked by how likely they are to slip away. The reason is worked out from their check-ins, food logs, weight and messages, not guessed.</CardDescription>
              </CardHeader>
              <CardContent>
                {d.atRisk.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Everyone looks on track. Nothing needs chasing today.</p>
                ) : (
                  <ul className="divide-y">
                    {d.atRisk.map((c) => (
                      <li key={c.clientId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="grid min-w-0 flex-1 gap-0.5">
                          <span className="flex items-center gap-2">
                            <Link href={`/coach/clients/${c.clientId}`} className={link}>
                              {c.name}
                            </Link>
                            <RiskBadge level={c.level} score={c.score} />
                          </span>
                          <span className="text-sm text-muted-foreground">{c.reason || "Several small signals add up."}</span>
                          <ThemeTags themes={c.themes} className="flex flex-wrap items-center gap-1 pt-0.5" />
                          {c.aiReason ? (
                            <span className="flex flex-wrap items-center gap-2 text-sm">
                              <AiLabel /> {c.aiReason}
                            </span>
                          ) : d.ai.available ? (
                            <ExplainRiskButton clientId={c.clientId} />
                          ) : null}
                        </div>
                        <div className="flex gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/coach/messages?client=${c.clientId}`}>
                              <MessageSquareIcon aria-hidden /> Message{c.unreadMessages > 0 ? ` (${c.unreadMessages})` : ""}
                            </Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <RiskCoverageNote coverage={d.riskCoverage} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Check-ins to review</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                {d.toReview.length === 0 ? (
                  <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
                ) : (
                  <ul className="divide-y">
                    {d.toReview.map((g) => (
                      <li key={g.clientId} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <Link href={g.count > 1 ? `/coach/inbox?filter=new&client=${g.clientId}` : `/coach/inbox?filter=new&open=${g.newestId}`} className={link}>
                          {g.clientName}
                        </Link>
                        <span className="flex items-center gap-2">
                          {g.flag ? <FlagBadge category={g.flag} /> : null}
                          <span className="text-xs text-muted-foreground">{g.count > 1 ? `${g.count} check-ins` : "1 check-in"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {d.counts.new > 0 ? (
                  <Button asChild variant="outline" size="sm" className="justify-self-start">
                    <Link href="/coach/inbox">Open inbox</Link>
                  </Button>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Missed check-ins</CardTitle>
              </CardHeader>
              <CardContent>
                {d.missedCheckIns.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No one has missed a check-in recently.</p>
                ) : (
                  <ul className="divide-y">
                    {d.missedCheckIns.map((g) => (
                      <li key={g.clientId} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <Link href={`/coach/clients/${g.clientId}`} className={link}>
                          {g.clientName}
                        </Link>
                        <Link href={`/coach/inbox?filter=missed&client=${g.clientId}`} className="text-right text-muted-foreground underline-offset-4 hover:underline">
                          {g.dates.length === 1 ? "due " : `${g.dates.length} missed: `}
                          <span className="tabular-nums">{g.dates.map(formatDMY).join(", ")}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Not logging food</CardTitle>
                <CardDescription>No food logged for a few days.</CardDescription>
              </CardHeader>
              <CardContent>
                {d.quiet.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Everyone has logged recently.</p>
                ) : (
                  <ul className="divide-y">
                    {d.quiet.map((c) => (
                      <li key={c.clientId} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <Link href={`/coach/clients/${c.clientId}?tab=nutrition`} className={link}>
                          {c.name}
                        </Link>
                        <span className="text-muted-foreground">{c.daysSinceLog === null ? "never logged" : `${plural(c.daysSinceLog, "day")}`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Unread messages</CardTitle>
              </CardHeader>
              <CardContent>
                {d.unread.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No unread messages.</p>
                ) : (
                  <ul className="divide-y">
                    {d.unread.map((u) => (
                      <li key={u.clientId} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <Link href={`/coach/messages?client=${u.clientId}`} className={link}>
                          {u.name}
                        </Link>
                        <span className="text-muted-foreground">{u.count} unread</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClockIcon className="size-5" aria-hidden /> Coming up
                </CardTitle>
                <CardDescription>Renewals in the next 14 days and clients starting this week.</CardDescription>
              </CardHeader>
              <CardContent>
                {d.upcoming.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing coming up.</p>
                ) : (
                  <ul className="divide-y">
                    {d.upcoming.map((u) => (
                      <li key={`${u.clientId}-${u.kind}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                        <Link href={`/coach/clients/${u.clientId}`} className={link}>
                          {u.name}
                        </Link>
                        <span className="text-muted-foreground">
                          {u.kind === "renewal" ? "Renewal" : "Starts"} {formatDMY(u.date)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
