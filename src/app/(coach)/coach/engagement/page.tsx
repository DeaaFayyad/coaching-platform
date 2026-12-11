import type { Metadata } from "next";
import { CheckIcon, MinusIcon } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { summariseEngagement, type Retention } from "@/lib/analytics/engagement";
import { summariseVideos } from "@/lib/analytics/video";
import { loadReviewVideos } from "@/lib/data/engagement";
import { requireCoach } from "@/lib/auth/session";
import { loadCheckInsSent } from "@/lib/data/engagement";
import { getRequestStats } from "@/lib/data/requests";
import { REASON_LABEL } from "@/lib/requests/spec";
import { addDays, formatDMY, todayIn } from "@/lib/format/au";
import { plural } from "@/lib/format/plural";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Engagement" };

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** A tick with words, a dash with words, or "not yet": never colour alone. */
function Kept({ v }: { v: Retention }) {
  if (v === null) return <span className="text-muted-foreground">Not yet</span>;
  return v ? (
    <span className="inline-flex items-center gap-1">
      <CheckIcon className="size-4 text-primary" aria-hidden /> Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <MinusIcon className="size-4" aria-hidden /> Quiet
    </span>
  );
}

export default async function EngagementPage() {
  const ctx = await requireCoach();
  const db = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const [clients, events, checkInsSent, requestStats, reviewVideos] = await Promise.all([
    db.from("clients").select("id, full_name, start_date").eq("status", "active").not("profile_id", "is", null).order("full_name").limit(1000),
    // Row-level security returns only events about this coach's own clients.
    db.from("analytics_events").select("client_id, name, created_at, props").gte("created_at", `${addDays(today, -130)}T00:00:00Z`).order("created_at", { ascending: false }).limit(20000),
    loadCheckInsSent(db, today),
    getRequestStats(db, today, 30),
    loadReviewVideos(db, today),
  ]);
  if (clients.error) throw clients.error;
  if (events.error) throw events.error;

  const e = summariseEngagement({
    clients: clients.data.map((c) => ({ id: c.id, name: c.full_name, startDate: c.start_date })),
    events: events.data.filter((x) => x.client_id !== null).map((x) => ({ clientId: x.client_id as string, name: x.name, createdAt: x.created_at, props: (x.props ?? {}) as Record<string, unknown> })),
    today,
    timeZone: ctx.profile.timezone,
    checkInsSent,
  });
  const t = e.totals;
  const videos = summariseVideos(reviewVideos, new Date());
  const pct = (a: number, b: number) => (b === 0 ? "–" : `${Math.round((a / b) * 100)}%`);

  return (
    <>
      <PageHeader title="Engagement" description="How your clients use the app. It counts that something happened, never what anyone wrote, and nothing a client keeps to themselves is in it." />
      <div className="grid gap-6">
        <section aria-label="This week" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Active in the last 7 days" value={`${t.activeLast7} of ${t.clients}`} />
          <Tile label="Looked at their progress" value={`${t.hubViewersLast7} of ${t.clients}`} note="Last 7 days" />
          <Tile label="Quick logs per client" value={String(t.quickLogDaysPerClient14)} note="Shared logs, last 14 days" />
          <Tile label="Check-ins with specifics" value={pct(t.checkInsWithSpecifics30, t.checkIns30)} note={`${t.checkInsWithSpecifics30} of ${t.checkIns30}, last 30 days`} />
          <Tile label="Asked for help now" value={String(t.helpNow30)} note="Last 30 days" />
          <Tile label="Congratulations sent" value={String(t.congratsSent30)} note="Last 30 days" />
          <Tile label="Recaps released" value={`${t.recaps.released} of ${t.recaps.generated}`} note="Of those drafted" />
          <Tile label="Recap shares" value={String(t.recaps.shared)} note="A count; what was shared is theirs" />
          <Tile
            label="Requests answered"
            value={requestStats.rate === null ? "–" : `${requestStats.rate}%`}
            note={requestStats.sent === 0 ? "You haven't sent any in the last 30 days" : `${requestStats.answered} of ${requestStats.sent} sent in the last 30 days${requestStats.reasons.length ? `. Reasons given for "can't right now": ${requestStats.reasons.map((r) => `${REASON_LABEL[r.reason].toLowerCase()} (${r.count})`).join(", ")}` : ""}`}
          />
        </section>

        {videos.reviews > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Review videos</CardTitle>
              <CardDescription>{plural(videos.reviews, "review")} published in the last 90 days.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <Tile label="Watched within 48 hours" value={pct(videos.within48.watched, videos.within48.of)} note={`${videos.within48.watched} of ${videos.within48.of}`} />
              <Tile label="Average watched" value={videos.completion === null ? "–" : `${videos.completion}%`} note="Of the videos that were opened" />
              <Tile label="Replied to" value={pct(videos.replied, videos.reviews)} note={`${videos.replied} of ${videos.reviews}`} />
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Still here at 30, 60 and 90 days</CardTitle>
            <CardDescription>A client counts as active if they used the app in the two weeks up to that day.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            {(["d30", "d60", "d90"] as const).map((k) => (
              <Tile key={k} label={`Day ${k.slice(1)}`} value={pct(e.retention[k].kept, e.retention[k].reached)} note={`${e.retention[k].kept} of ${e.retention[k].reached} who have reached it`} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>By client</CardTitle>
            <CardDescription>Days active and use over the last 30 days.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {e.clients.length === 0 ? (
              <p className="text-sm text-muted-foreground">No clients have joined yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client</TableHead>
                    <TableHead className="text-right">Days active</TableHead>
                    <TableHead className="text-right">Progress views</TableHead>
                    <TableHead className="text-right">Quick logs (14d)</TableHead>
                    <TableHead className="text-right">Notes</TableHead>
                    <TableHead>Last active</TableHead>
                    <TableHead>Day 30</TableHead>
                    <TableHead>Day 60</TableHead>
                    <TableHead>Day 90</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {e.clients.map((c) => (
                    <TableRow key={c.clientId}>
                      <TableCell className="font-medium">{c.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.daysActive30}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.hubViews30}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.quickLogs14}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.notes30}</TableCell>
                      <TableCell>{c.lastActive ? formatDMY(c.lastActive) : "Not yet"}</TableCell>
                      <TableCell>
                        <Kept v={c.retention.d30} />
                      </TableCell>
                      <TableCell>
                        <Kept v={c.retention.d60} />
                      </TableCell>
                      <TableCell>
                        <Kept v={c.retention.d90} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
