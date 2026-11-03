import { CheckCircle2Icon, RotateCcwIcon } from "lucide-react";
import { AnnotatedVideo } from "@/components/coach/requests/annotated-video";
import type { SubmissionView } from "@/lib/data/requests";
import { formatDateTime } from "@/lib/format/au";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

/** One answer: the video to play, the photo to see, the words or the number. The same for the coach and the client (links are signed per viewer). */
export function SubmissionBody({ s, timeZone, canAnnotate = false }: { s: SubmissionView; timeZone: string; /** The coach can pin notes to moments of a video. */ canAnnotate?: boolean }) {
  return (
    <div className="grid gap-2">
      {s.kind === "video" ? (
        s.url ? (
          <AnnotatedVideo submissionId={s.id} url={s.url} poster={s.thumbUrl} label={`Video sent ${formatDateTime(s.createdAt, timeZone)}`} initial={s.notes} canAnnotate={canAnnotate} />
        ) : (
          <p className="text-body text-muted-foreground">The video isn&apos;t available right now.</p>
        )
      ) : s.kind === "photo" ? (
        s.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
          <img src={s.url} alt={`Photo sent ${formatDateTime(s.createdAt, timeZone)}`} className="max-h-[70dvh] w-auto max-w-full rounded-xl bg-muted object-contain" />
        ) : (
          <p className="text-body text-muted-foreground">The photo isn&apos;t available right now.</p>
        )
      ) : s.kind === "number" ? (
        <p className="text-title tabular-nums">
          {s.value !== null ? nf.format(s.value) : "–"} {s.unit ?? ""}
        </p>
      ) : (
        <p className="whitespace-pre-wrap text-body">{s.body}</p>
      )}
      <p className="text-caption text-muted-foreground">
        Sent {formatDateTime(s.createdAt, timeZone)}
        {s.kind === "video" && s.durationSeconds ? ` · ${Math.round(s.durationSeconds)} s` : ""}
      </p>
    </div>
  );
}

/** The coach's review, as the client (or the coach) reads it back. */
export function ReviewLine({ s, who }: { s: SubmissionView; who: string }) {
  if (!s.verdict) return null;
  const good = s.verdict === "looks_good";
  return (
    <p className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-body">
      {good ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : <RotateCcwIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
      <span>
        <span className="font-medium">{good ? "Looks good" : "Another go, please"}</span>
        {s.reviewComment ? <span className="block whitespace-pre-wrap">{s.reviewComment}</span> : null}
        <span className="block text-caption text-muted-foreground">{who}</span>
      </span>
    </p>
  );
}
