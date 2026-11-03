import { TrophyIcon } from "lucide-react";
import type { ReactNode } from "react";
import { MuscleBars } from "@/components/client/workout/finish-sheet";
import { Badge } from "@/components/ui/badge";
import type { SessionDetail } from "@/lib/data/training";
import { formatDMY } from "@/lib/format/au";
import { describePrevious } from "@/lib/training/draft";
import { describePr } from "@/lib/training/pr";
import { describeWorkoutTime } from "@/lib/training/session-stats";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });
const SET_LABEL = { warmup: "Warm-up", drop: "Drop set", failure: "To failure", normal: "" } as const;

/** One headline number. Compact on purpose: three of these sit side by side on a 375px phone. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-muted/60 px-3 py-2.5">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * A finished workout, read-only: the numbers, what was done set by set, the notes, and (passed in by the page, since the photos are
 * signed per viewer) the photos and videos. Shared by the client's history and the coach's view of a client. `actions` are the
 * buttons that only suit one viewer ("Repeat this workout", "Edit").
 */
export function SessionSummary({ detail, actions, media, feedback, prReactions, readiness }: { detail: SessionDetail; actions?: ReactNode; media?: ReactNode; /** Comments on the workout. */ feedback?: ReactNode; /** Reactions under one personal best, by its record id. */ prReactions?: (recordId: string) => ReactNode; /** How they said they arrived (their own three taps), as one plain line. */ readiness?: string | null }) {
  const { session, exercises, prs, totals, elapsedSeconds, muscles } = detail;
  const realPrs = prs.filter((p) => !p.isBaseline);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-title">{session.title}</h1>
        <p className="text-sm text-muted-foreground">
          {formatDMY(session.performed_on)}
          {session.completed_at ? "" : " · not finished"}
        </p>
        {session.description ? <p className="mt-1 whitespace-pre-wrap text-body">{session.description}</p> : null}
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Figure label="Time" value={elapsedSeconds ? describeWorkoutTime(elapsedSeconds) : "–"} />
        <Figure label="Working sets" value={String(totals.sets)} />
        <Figure label="Lifted" value={totals.volumeKg > 0 ? `${nf.format(totals.volumeKg)} kg` : "–"} />
      </dl>

      {readiness ? <p className="text-caption text-muted-foreground">How they arrived: {readiness}</p> : null}

      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}

      {realPrs.length > 0 ? (
        <section aria-labelledby="prs" className="grid gap-2 rounded-2xl border border-primary/40 bg-card p-4">
          <h2 id="prs" className="flex items-center gap-2 text-headline">
            <TrophyIcon className="size-5 text-primary" aria-hidden /> Personal bests
          </h2>
          <ul className="grid gap-1.5 text-sm">
            {realPrs.map((p) => (
              <li key={`${p.exerciseId}-${p.type}`} className="grid gap-1.5">
                <span>
                  <span className="font-medium">{p.name}</span>: {describePr(p.type, p.value)}
                  {p.previousValue !== null ? <span className="text-muted-foreground"> (was {nf.format(p.previousValue)}{p.type === "max_reps" || p.type === "max_duration" || p.type === "max_distance" ? "" : " kg"})</span> : null}
                </span>
                {prReactions ? prReactions(p.id) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {exercises.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sets were logged.</p>
      ) : (
        <ul className="grid gap-3">
          {exercises.map((e) => (
            <li key={e.exerciseId} className="rounded-2xl border bg-card p-4">
              <p className="font-semibold">{e.name}</p>
              {e.skipped ? <p className="mt-1 text-sm text-muted-foreground">Skipped this one.</p> : null}
              {e.sets.length > 0 ? (
                <ol className="mt-2 grid gap-1 text-sm" aria-label={`${e.name} sets`}>
                  {e.sets.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 tabular-nums">
                      <span className="w-6 text-muted-foreground">{s.setType === "warmup" ? "W" : s.setType === "drop" ? "D" : s.setType === "failure" ? "F" : s.setNumber}</span>
                      <span>{describePrevious(e.type, s)}</span>
                      {s.rpe ? <Badge variant="outline">RPE {s.rpe}</Badge> : null}
                      {s.setType !== "normal" ? <Badge variant="secondary">{SET_LABEL[s.setType]}</Badge> : null}
                    </li>
                  ))}
                </ol>
              ) : null}
              {e.note ? <p className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-2.5 text-sm">{e.note}</p> : null}
            </li>
          ))}
        </ul>
      )}

      {muscles.length > 0 ? (
        <section aria-labelledby="muscles" className="grid gap-2">
          <h2 id="muscles" className="text-headline">
            Muscles worked
          </h2>
          <MuscleBars muscles={muscles} />
        </section>
      ) : null}

      {session.notes ? (
        <div className="rounded-2xl bg-muted p-4 text-sm">
          <p className="mb-1 font-medium">Notes</p>
          <p className="whitespace-pre-wrap">{session.notes}</p>
        </div>
      ) : null}

      {media}
      {feedback}
    </div>
  );
}
