import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import { CloseButton, ReviewForm } from "@/components/coach/requests/review-panel";
import { StatusBadge } from "@/components/coach/requests/request-rows";
import { ReviewLine, SubmissionBody } from "@/components/coach/requests/submission-view";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { requireCoach } from "@/lib/auth/session";
import { getRequestReview } from "@/lib/data/requests";
import { formatDMY } from "@/lib/format/au";
import { DUE_LABELS, REASON_LABEL, REMINDER_LABELS, TYPE_SPECS } from "@/lib/requests/spec";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Request" };

export default async function RequestReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const db = await createClient();
  const data = await getRequestReview(db, id);
  if (!data) notFound();
  const { request: r, submissions, activity } = data;
  const latest = submissions[0];
  const needsReview = r.status === "submitted" && latest && !latest.verdict;

  return (
    <div className="grid max-w-3xl gap-6">
      <AutoRefresh />
      <div>
        <Link href="/coach/requests" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> Requests
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{r.title}</h1>
          <StatusBadge status={r.status} />
          <span className="ml-auto">
            <CloseButton requestId={r.id} closed={r.status === "closed"} />
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          <Link href={`/coach/clients/${r.clientId}?tab=requests`} className="underline-offset-4 hover:underline">
            {r.clientName}
          </Link>{" "}
          · {TYPE_SPECS[r.type].label}
          {r.exerciseLabel ? ` · ${r.exerciseLabel}` : ""} · sent {formatDMY(r.createdAt.slice(0, 10))}
        </p>
      </div>

      <section aria-label="What you asked" className="grid gap-2 rounded-2xl border p-4">
        {r.instructions ? <p className="whitespace-pre-wrap text-body">{r.instructions}</p> : <p className="text-body text-muted-foreground">No instructions.</p>}
        <p className="text-caption text-muted-foreground">
          {DUE_LABELS[r.dueKind]}
          {r.dueKind === "by_date" && r.dueOn ? `: ${formatDMY(r.dueOn)}` : ""} · {REMINDER_LABELS[r.reminderMode].label}
          {r.repeatUntilDone ? ` · up to ${r.repeatCap} times per workout` : ""}
        </p>
        {r.exampleUrl ? (
          <a href={r.exampleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium underline underline-offset-4">
            Example you shared <ExternalLinkIcon className="size-3.5" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
      </section>

      {activity.shown + activity.passed + activity.later + activity.cant > 0 ? (
        <section aria-label="How they've responded to reminders" className="rounded-2xl bg-muted/50 p-4 text-sm">
          <p>
            Reminded {activity.shown} {activity.shown === 1 ? "time" : "times"}
            {activity.later > 0 ? `, said "later" ${activity.later}` : ""}
            {activity.passed > 0 ? `, passed ${activity.passed}` : ""}.
          </p>
          {activity.cant > 0 ? (
            <p className="mt-1">
              They let you know they can&apos;t right now ({activity.reasons.map((x) => REASON_LABEL[x.reason].toLowerCase()).join(", ") || "no reason given"}). A short message or an example might help.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="answers" className="grid gap-4">
        <h2 id="answers" className="text-headline">
          {submissions.length === 0 ? "No answer yet" : submissions.length === 1 ? "Their answer" : `Their answers (${submissions.length})`}
        </h2>
        {submissions.length === 0 ? <p className="text-body text-muted-foreground">You&apos;ll get a notification when they send something.</p> : null}
        {submissions.map((s, i) => (
          <article key={s.id} className="grid gap-3 rounded-2xl border bg-card p-4" aria-label={i === 0 ? "Latest answer" : "Earlier answer"}>
            <SubmissionBody s={s} timeZone={ctx.profile.timezone} canAnnotate />
            <ReviewLine s={s} who="Your review" />
            {i === 0 && (needsReview || (!s.verdict && r.status !== "closed")) ? <ReviewForm submissionId={s.id} /> : null}
          </article>
        ))}
      </section>
    </div>
  );
}
