"use client";

import { plural } from "@/lib/format/plural";
import { ExternalLinkIcon, Loader2Icon, StarIcon } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Sparkline } from "@/components/charts/sparkline";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getExerciseDetail, saveExerciseCoachNote, setExerciseFavourite } from "@/lib/actions/exercises";
import type { ExerciseDetail } from "@/lib/data/exercise-detail";
import { formatDMY } from "@/lib/format/au";
import { TYPE_SPECS } from "@/lib/training/exercise-types";

const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const MUSCLE_NAMES: Record<string, string> = { quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", chest: "Chest", lats: "Lats", mid_back: "Mid back", lower_back: "Lower back", traps: "Traps", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms", abs: "Abs", adductors: "Adductors", abductors: "Abductors", neck: "Neck" };

/**
 * Everything about one exercise, in a sheet: how to do it (pictures when we have them, steps), the coach's own cues and demo
 * video, the person's own history with it, their records and an estimated-1RM trend. A coach also sees their own cues and video
 * link here to edit, which their clients then see. `clientId` is whose history a coach is looking at.
 */
export function ExerciseSheet({ exerciseId, open, onOpenChange, clientId, name }: { exerciseId: string | null; open: boolean; onOpenChange: (o: boolean) => void; clientId?: string; name?: string }) {
  const [detail, setDetail] = useState<ExerciseDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !exerciseId || loadedFor === `${exerciseId}:${clientId ?? ""}`) return;
    let live = true;
    getExerciseDetail({ exercise_id: exerciseId, client_id: clientId }).then((res) => {
      if (!live) return;
      if (res.ok) {
        setDetail(res.data);
        setFailed(null);
        setLoadedFor(`${exerciseId}:${clientId ?? ""}`);
      } else setFailed(res.message);
    });
    return () => {
      live = false;
    };
  }, [open, exerciseId, clientId, loadedFor]);

  const loading = open && !failed && loadedFor !== `${exerciseId}:${clientId ?? ""}`;
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={detail && !loading ? detail.name : (name ?? "Exercise")} description={detail && !loading ? `${pretty(detail.muscleGroup)} · ${pretty(detail.equipment)} · ${TYPE_SPECS[detail.exerciseType].label}` : undefined} className="md:max-w-xl">
      {failed ? (
        <p role="alert" className="py-4 text-body text-muted-foreground">
          {failed}
        </p>
      ) : loading || !detail ? (
        <div role="status" className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Loading
        </div>
      ) : (
        <ExerciseDetailView detail={detail} onChange={setDetail} />
      )}
    </BottomSheet>
  );
}

/** The sheet's content, separate from loading it, so it can be previewed and tested with made-up data. */
export function ExerciseDetailView({ detail, onChange }: { detail: ExerciseDetail; onChange: (d: ExerciseDetail) => void }) {
  const [pending, start] = useTransition();
  const trend = detail.est1rm.map((p) => p.value);
  return (
    <div className="grid gap-5 pb-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {detail.level ? <Badge variant="outline">{pretty(detail.level)}</Badge> : null}
        {detail.mechanic ? <Badge variant="outline">{pretty(detail.mechanic)}</Badge> : null}
        {detail.category ? <Badge variant="outline">{pretty(detail.category)}</Badge> : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto"
          aria-pressed={detail.isFavourite}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const next = !detail.isFavourite;
              const res = await setExerciseFavourite({ exercise_id: detail.id, on: next });
              if (res.ok) onChange({ ...detail, isFavourite: next });
              else toast.error(res.message);
            })
          }
        >
          <StarIcon className={detail.isFavourite ? "fill-primary text-primary" : ""} aria-hidden /> {detail.isFavourite ? "Starred" : "Star"}
        </Button>
      </div>

      {detail.images.length > 0 ? (
        <figure className="grid gap-1.5" aria-label="Pictures of the exercise">
          <ul className="grid grid-cols-2 gap-2">
            {detail.images.map((src, i) => (
              <li key={src} className="grid gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- our own copy in public storage, small */}
                <img src={src} alt={`${detail.name}: ${detail.images.length === 2 ? (i === 0 ? "start position" : "end position") : `picture ${i + 1}`}`} loading="lazy" className="aspect-[4/3] w-full rounded-xl bg-muted object-cover" />
                <span className="text-caption text-muted-foreground">{detail.images.length === 2 ? (i === 0 ? "Start position" : "End position") : `Step ${i + 1}`}</span>
              </li>
            ))}
          </ul>
          <figcaption className="text-micro text-muted-foreground">Pictures: free-exercise-db, released into the public domain (Unlicense). Who took them is not documented there.</figcaption>
        </figure>
      ) : null}

      {detail.cues || detail.video ? (
        <section aria-labelledby="coach-cues" className="grid gap-2 rounded-2xl bg-brand-soft p-4">
          <h3 id="coach-cues" className="text-body font-semibold text-brand-soft-foreground">
            From your coach
          </h3>
          {detail.cues ? <p className="whitespace-pre-line text-body">{detail.cues}</p> : null}
          {detail.video ? (
            <Button asChild variant="outline" className="h-11 w-fit">
              <a href={detail.video.url} target="_blank" rel="noopener noreferrer">
                Watch the demo on {detail.video.label} <ExternalLinkIcon aria-hidden />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          ) : null}
        </section>
      ) : null}

      {detail.steps.length > 0 ? (
        <section aria-labelledby="how-to" className="grid gap-2">
          <h3 id="how-to" className="text-body font-semibold">
            How to do it
          </h3>
          <ol className="grid list-decimal gap-2 pl-5 text-body marker:text-muted-foreground">
            {detail.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>
      ) : null}

      {detail.primaryMuscles.length > 0 ? (
        <section aria-labelledby="muscles" className="grid gap-2">
          <h3 id="muscles" className="text-body font-semibold">
            Muscles
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {detail.primaryMuscles.map((m) => (
              <Badge key={m} variant="soft">
                {MUSCLE_NAMES[m] ?? pretty(m)}
              </Badge>
            ))}
            {detail.secondaryMuscles.map((m) => (
              <Badge key={m} variant="outline">
                {MUSCLE_NAMES[m] ?? pretty(m)}
              </Badge>
            ))}
          </div>
          <p className="text-caption text-muted-foreground">Main muscles are tinted; helpers are outlined.</p>
        </section>
      ) : null}

      <section aria-labelledby="history" className="grid gap-2">
        <h3 id="history" className="text-body font-semibold">
          History
        </h3>
        {detail.records ? <p className="text-body">Records: {detail.records.summary}</p> : null}
        {trend.length >= 2 ? (
          <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-3">
            <Sparkline values={trend} width={160} height={40} className="shrink-0 text-primary" fill />
            <p className="text-caption text-muted-foreground">
              Estimated 1RM: {new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(trend[0])} to {new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 }).format(trend[trend.length - 1])} kg over {plural(trend.length, "session")}
            </p>
          </div>
        ) : null}
        {detail.history.length === 0 ? (
          <p className="text-body text-muted-foreground">No sessions with this one yet.</p>
        ) : (
          <ul className="grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10">
            {detail.history.map((h) => (
              <li key={h.date} className="grid gap-0.5 px-3 py-2.5">
                <span className="text-caption text-muted-foreground">{formatDMY(h.date)}</span>
                <span className="text-body">{h.summary}</span>
                {h.best ? <span className="text-caption text-muted-foreground">{h.best}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail.myNote ? <CoachNoteForm detail={detail} onSaved={(note) => onChange({ ...detail, myNote: note, cues: note.cues || detail.cues })} /> : null}

      <p className="text-micro text-muted-foreground">
        {detail.source.label}
        {detail.source.license ? ` · ${detail.source.license.replace(/;.*$/, "")}` : ""}
      </p>
    </div>
  );
}

function CoachNoteForm({ detail, onSaved }: { detail: ExerciseDetail; onSaved: (n: { cues: string; videoUrl: string }) => void }) {
  const [cues, setCues] = useState(detail.myNote?.cues ?? "");
  const [video, setVideo] = useState(detail.myNote?.videoUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 rounded-2xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await saveExerciseCoachNote({ exercise_id: detail.id, cues, video_url: video });
          if (!res.ok) return setError(res.fieldErrors?.video_url?.[0] ?? res.message);
          toast.success(res.data.message);
          onSaved({ cues, videoUrl: video });
        });
      }}
    >
      <h3 className="text-body font-semibold">Your cues for your clients</h3>
      <div className="grid gap-1">
        <label htmlFor={`cues-${detail.id}`} className="text-caption text-muted-foreground">
          Coaching cues
        </label>
        <Textarea id={`cues-${detail.id}`} value={cues} onChange={(e) => setCues(e.target.value)} rows={3} maxLength={2000} className="text-base text-foreground" placeholder="Brace first, then lower. Drive through the mid-foot." />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`video-${detail.id}`} className="text-caption text-muted-foreground">
          Demo video link (YouTube, Vimeo or any https link)
        </label>
        <Input id={`video-${detail.id}`} value={video} onChange={(e) => setVideo(e.target.value)} type="url" inputMode="url" placeholder="https://" className="h-11 text-base text-foreground" />
      </div>
      {error ? (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-11 w-fit" disabled={pending} aria-busy={pending}>
        Save
      </Button>
    </form>
  );
}
