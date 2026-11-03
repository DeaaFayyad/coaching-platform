import type { Metadata } from "next";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { RequestRows } from "@/components/coach/requests/request-rows";
import { RequestButton } from "@/components/coach/requests/request-sheet";
import { TemplatesPanel } from "@/components/coach/requests/templates-panel";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";
import { getRequestStats, listCoachRequests, listRequestTemplates } from "@/lib/data/requests";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Requests" };

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export default async function RequestsPage() {
  const ctx = await requireCoach();
  const db = await createClient();
  const [items, templates, stats] = await Promise.all([listCoachRequests(db), listRequestTemplates(db), getRequestStats(db, todayIn(ctx.profile.timezone), 30)]);
  const by = (...s: string[]) => items.filter((r) => s.includes(r.status));
  const review = by("submitted");

  return (
    <>
      <AutoRefresh />
      <PageHeader title="Requests" description="Ask a client for a form video, a photo, a weigh-in or a few words, and they're reminded in context until it's done." actions={<RequestButton label="New request" variant="default" size="default" />} />
      <div className="grid gap-8">
        <section aria-label="Summary" className="grid gap-3 sm:grid-cols-3">
          <Tile label="Ready to review" value={String(review.length)} note={review.length === 0 ? "Nothing waiting for you" : "Answers your clients have sent"} />
          <Tile label="Waiting for a client" value={String(by("open", "needs_redo").length)} />
          <Tile label="Answered, last 30 days" value={stats.rate === null ? "–" : `${stats.rate}%`} note={stats.sent === 0 ? "No requests sent yet" : `${stats.answered} of ${stats.sent}`} />
        </section>

        <section aria-labelledby="review" className="grid gap-2">
          <h2 id="review" className="text-headline">
            Ready to review
          </h2>
          <RequestRows items={review} empty="Nothing to review. When a client sends something, it shows here and in your notifications." />
        </section>

        <section aria-labelledby="waiting" className="grid gap-2">
          <h2 id="waiting" className="text-headline">
            Waiting for the client
          </h2>
          <RequestRows items={by("open", "needs_redo")} empty="Nothing waiting." />
        </section>

        <section aria-labelledby="done" className="grid gap-2">
          <h2 id="done" className="text-headline">
            Reviewed and closed
          </h2>
          <RequestRows items={by("reviewed", "closed").slice(0, 30)} empty="Nothing here yet." />
        </section>

        <section aria-labelledby="templates" className="grid gap-2">
          <h2 id="templates" className="text-headline">
            Templates
          </h2>
          <p className="text-sm text-muted-foreground">Send one to one client or several at once. Save your own from the request form.</p>
          <TemplatesPanel templates={templates} />
        </section>
      </div>
    </>
  );
}
