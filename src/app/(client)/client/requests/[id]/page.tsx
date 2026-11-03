import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { AnswerDetail, WithdrawButton } from "@/components/client/requests/answer-detail";
import { ReviewLine, SubmissionBody } from "@/components/coach/requests/submission-view";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { requireClient } from "@/lib/auth/session";
import { getClientRequest } from "@/lib/data/requests";
import { formatDMY, todayIn } from "@/lib/format/au";
import { needsAnswer, timingLine } from "@/lib/requests/rules";
import { CLIENT_STATUS, TYPE_SPECS } from "@/lib/requests/spec";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Request" };

export default async function ClientRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireClient();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const supabase = await createClient();
  const data = await getClientRequest(supabase, id, ctx.client.id);
  if (!data) notFound();
  const { request: r, submissions } = data;
  const coach = ctx.coachName.split(/\s+/)[0];
  const timing = timingLine(r, todayIn(ctx.profile.timezone));
  const unreviewed = submissions.some((s) => s.status === "uploaded" && !s.verdict);

  return (
    <div className="grid max-w-2xl gap-5">
      <AutoRefresh />
      <Link href="/client/requests" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Requests
      </Link>
      <div>
        <h1 className="text-title">{r.title}</h1>
        <p className="text-sm text-muted-foreground">
          {TYPE_SPECS[r.type].label} · {CLIENT_STATUS[r.status]} · asked {formatDMY(r.createdAt.slice(0, 10))}
        </p>
        {timing && needsAnswer(r) ? <p className="text-caption text-muted-foreground">{timing}</p> : null}
      </div>

      {needsAnswer(r) ? <AnswerDetail request={r} /> : r.instructions ? <p className="whitespace-pre-wrap text-body">{r.instructions}</p> : null}

      {submissions.length > 0 ? (
        <section aria-labelledby="sent" className="grid gap-3">
          <h2 id="sent" className="text-headline">
            What you sent
          </h2>
          {submissions.map((s) => (
            <article key={s.id} className="grid gap-3 rounded-2xl border bg-card p-4">
              <SubmissionBody s={s} timeZone={ctx.profile.timezone} />
              {s.status === "pending" ? <p className="text-caption text-muted-foreground">Still on its way up. It sends in the background.</p> : null}
              <ReviewLine s={s} who={coach} />
            </article>
          ))}
          {unreviewed && r.status === "submitted" ? <WithdrawButton requestId={r.id} /> : null}
        </section>
      ) : null}
    </div>
  );
}
