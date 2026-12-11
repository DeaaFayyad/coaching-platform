import type { Metadata } from "next";
import Link from "next/link";
import { InboxIcon } from "lucide-react";
import { InboxDetail } from "@/components/coach/inbox-detail";
import { FlagBadge, ReviewBadge } from "@/components/coach/review-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { CheckInVideos, VideoReplies } from "@/components/video/inbox-videos";
import { loadInboxAi } from "@/lib/ai/features/inbox";
import { loadWeek } from "@/lib/data/week";
import { requireCoach } from "@/lib/auth/session";
import { getCheckInDetail, INBOX_FILTERS, inboxCounts, listInbox, type InboxFilter } from "@/lib/data/checkins";
import { dateWithRelative, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Inbox" };

/** AI actions invoked from this page (brief, draft) can take a while on a slow model. */
export const maxDuration = 120;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ filter?: string; open?: string; client?: string; flag?: string }> }) {
  const ctx = await requireCoach();
  const query = await searchParams;
  const today = todayIn(ctx.profile.timezone);
  const filter: InboxFilter = INBOX_FILTERS.some((f) => f.key === query.filter) ? (query.filter as InboxFilter) : "new";
  const clientId = query.client && uuidField.safeParse(query.client).success ? query.client : undefined;
  const openParam = query.open && uuidField.safeParse(query.open).success ? query.open : undefined;
  /** Arrived from a flag on the dashboard: show the words it came from. */
  const fromFlag = !!query.flag && uuidField.safeParse(query.flag).success;

  const supabase = await createClient();
  // A link from a notification may point at an item the current filter doesn't show: still open it. Every database call is a full
  // round trip, so an item named in the link is read next to the list; otherwise the first in the list is read once the list is in.
  const [items, counts, linked] = await Promise.all([listInbox(supabase, filter, today, clientId), inboxCounts(supabase, today), openParam ? getCheckInDetail(supabase, openParam) : null]);
  const selectedId = openParam ?? items[0]?.id;
  const detail = openParam ? linked : selectedId ? await getCheckInDetail(supabase, selectedId) : null;
  // The AI view and the client's week (as this coach can read it; rules only, no AI is called while the page loads) both follow from the check-in, so they are read together.
  const [ai, weekData] = detail ? await Promise.all([loadInboxAi(supabase, ctx.coach.id, detail), detail.state === "submitted" ? loadWeek(supabase, detail.clientId, detail.dueOn) : null]) : [null, null];
  const week = weekData && ai ? { patterns: weekData.patterns.map((p) => p.summary), worth: weekData.mismatches.map((m) => m.note), daysLogged: weekData.logs.length, ai: { available: ai.availability.available, message: ai.availability.message } } : null;

  const href = (id?: string, f: InboxFilter = filter) => {
    const p = new URLSearchParams();
    p.set("filter", f);
    if (clientId) p.set("client", clientId);
    if (id) p.set("open", id);
    return `/coach/inbox?${p.toString()}`;
  };
  const index = detail ? items.findIndex((i) => i.id === detail.id) : -1;
  const nextHref = index >= 0 && items[index + 1] ? href(items[index + 1].id) : null;
  const prevHref = index > 0 ? href(items[index - 1].id) : null;
  const count = (f: InboxFilter) => (f === "new" ? counts.new : f === "follow_up" ? counts.followUp : f === "missed" ? counts.missed : null);

  return (
    <>
      <PageHeader title="Inbox" description="Every check-in in one place. Review, reply and move on." />
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr] lg:items-start">
        <section aria-label="Check-ins" className={cn("grid gap-3", openParam && "hidden lg:grid")}>
          <nav aria-label="Filter" className="flex flex-wrap gap-1">
            {INBOX_FILTERS.map((f) => {
              const n = count(f.key);
              const active = f.key === filter;
              return (
                <Link
                  key={f.key}
                  href={href(undefined, f.key)}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
                >
                  {f.label}
                  {n ? <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-primary-foreground/20" : "bg-muted")}>{n}</span> : null}
                </Link>
              );
            })}
          </nav>
          {clientId ? (
            <p className="text-sm text-muted-foreground">
              Showing one client.{" "}
              <Link href={href(undefined).replace(/&?client=[^&]+/, "")} className="underline underline-offset-4">
                Show everyone
              </Link>
            </p>
          ) : null}

          <VideoReplies coachId={ctx.user.id} timeZone={ctx.profile.timezone} clientId={clientId} />

          {items.length === 0 ? (
            <EmptyState icon={InboxIcon} title={filter === "new" ? "Inbox zero" : "Nothing here"} description={filter === "new" ? "No new check-ins to review. Nice." : "No check-ins match this filter."} />
          ) : (
            <ul className="grid gap-1.5">
              {items.map((i) => (
                <li key={i.id}>
                  <Link
                    href={href(i.id)}
                    aria-current={detail?.id === i.id ? "true" : undefined}
                    className={cn("grid gap-1 rounded-xl border p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", detail?.id === i.id ? "border-primary bg-primary/5" : "hover:bg-muted", i.flags.length > 0 && "border-destructive/50")}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate font-medium", i.reviewStatus === "new" && "font-semibold")}>{i.clientName}</span>
                      <ReviewBadge state={i.state} status={i.reviewStatus} />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Check-in for {dateWithRelative(i.dueOn, today)}
                    </span>
                    {i.flags.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {i.flags.map((c) => (
                          <FlagBadge key={c} category={c} />
                        ))}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Check-in" className={cn(!openParam && "hidden lg:block")}>
          {detail && ai ? (
            <InboxDetail key={detail.id} detail={detail} timeZone={ctx.profile.timezone} prevHref={prevHref} nextHref={nextHref} listHref={href(undefined)} ai={ai} week={week} fromFlag={fromFlag} videos={<CheckInVideos checkInId={detail.id} coachId={ctx.user.id} timeZone={ctx.profile.timezone} />} />
          ) : (
            <EmptyState icon={InboxIcon} title="Select a check-in" description="Pick one from the list to read the answers, see trends and reply." className="hidden lg:flex" />
          )}
        </section>
      </div>
    </>
  );
}
