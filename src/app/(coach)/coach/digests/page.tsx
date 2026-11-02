import type { Metadata } from "next";
import { NewspaperIcon } from "lucide-react";
import { DigestCard, type DigestView } from "@/components/ai/digest-card";
import { GenerateDigestsButton } from "@/components/ai/generate-digests-button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";
import { digestWeekFor } from "@/lib/digests/types";
import { formatDMY, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Weekly summaries" };

export const maxDuration = 120;

export default async function DigestsPage() {
  const ctx = await requireCoach();
  const db = await createClient();
  const { data, error } = await db.from("weekly_digests").select("id, week_start, status, ai_assisted, headline, wins, focus, stats, feedback, clients(full_name)").neq("status", "discarded").order("week_start", { ascending: false }).limit(60);
  if (error) throw error;

  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const views: DigestView[] = data.map((d) => ({
    id: d.id,
    clientName: d.clients?.full_name ?? "Client",
    weekStart: d.week_start,
    status: d.status as DigestView["status"],
    aiAssisted: d.ai_assisted,
    headline: d.headline,
    wins: strings(d.wins),
    focus: strings(d.focus),
    stats: (d.stats ?? {}) as DigestView["stats"],
    feedback: (d.feedback ?? 0) as -1 | 0 | 1,
  }));
  const drafts = views.filter((v) => v.status === "draft");
  const sent = views.filter((v) => v.status === "approved");
  const week = digestWeekFor(todayIn(ctx.profile.timezone));

  return (
    <>
      <PageHeader title="Weekly summaries" description="A short review of each client's week. Drafted for you; they only reach a client when you approve them." actions={<GenerateDigestsButton weekLabel={formatDMY(week)} />} />
      {views.length === 0 ? (
        <EmptyState icon={NewspaperIcon} title="No summaries yet" description="Drafts are prepared each Monday. You can also prepare last week's now." />
      ) : (
        <div className="grid max-w-3xl gap-6">
          {drafts.length > 0 ? (
            <section aria-label="Drafts to review" className="grid gap-3">
              <h2 className="text-lg font-semibold">To review ({drafts.length})</h2>
              {drafts.map((d) => (
                <DigestCard key={d.id} d={d} />
              ))}
            </section>
          ) : null}
          {sent.length > 0 ? (
            <section aria-label="Sent" className="grid gap-3">
              <h2 className="text-lg font-semibold">Sent</h2>
              {sent.slice(0, 12).map((d) => (
                <DigestCard key={d.id} d={d} />
              ))}
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
