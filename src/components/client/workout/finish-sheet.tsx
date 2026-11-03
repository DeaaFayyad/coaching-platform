"use client";

import { Loader2Icon, TrophyIcon } from "lucide-react";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { LivePr } from "@/lib/training/pr-live";
import { describePr } from "@/lib/training/pr";
import type { MuscleVolume, SessionTotals } from "@/lib/training/session-stats";
import { describeWorkoutTime } from "@/lib/training/session-stats";

const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

/** Sets per muscle group as plain bars, with the numbers beside them (the chart is a picture; the numbers are the content). */
export function MuscleBars({ muscles }: { muscles: MuscleVolume[] }) {
  if (muscles.length === 0) return null;
  const max = Math.max(...muscles.map((m) => m.sets));
  return (
    <figure className="grid gap-2" aria-label="Working sets by muscle group">
      <ul className="grid gap-1.5">
        {muscles.map((m) => (
          <li key={m.group} className="grid grid-cols-[6rem_1fr_auto] items-center gap-2 text-caption">
            <span className="truncate">{pretty(m.group)}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(6, (m.sets / max) * 100)}%` }} />
            </span>
            <span className="tabular-nums text-muted-foreground">
              {m.sets} {m.sets === 1 ? "set" : "sets"}
              {m.volumeKg > 0 ? ` · ${nf.format(m.volumeKg)} kg` : ""}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * The last step: name it, say a line about it, see what you did, and save. The numbers come from the sets you ticked. Nothing here
 * scores the workout; a short or light day reads the same as any other.
 */
export function FinishSheet({
  open,
  onOpenChange,
  title,
  onTitle,
  description,
  onDescription,
  notes,
  onNotes,
  totals,
  muscles,
  elapsedSeconds,
  livePrs,
  mediaCount,
  error,
  saving,
  onSave,
  requests = null,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  onTitle: (v: string) => void;
  description: string;
  onDescription: (v: string) => void;
  notes: string;
  onNotes: (v: string) => void;
  totals: SessionTotals;
  muscles: MuscleVolume[];
  elapsedSeconds: number;
  livePrs: { name: string; pr: LivePr }[];
  mediaCount: number;
  error: string | null;
  saving: boolean;
  onSave: () => void;
  /** What the coach asked for that is still open, offered once more. Never in the way of saving. */
  requests?: React.ReactNode;
}) {
  const stat = (label: string, value: string) => (
    <div className="grid gap-0.5 rounded-xl bg-muted/60 p-3">
      <span className="text-caption text-muted-foreground">{label}</span>
      <span className="text-headline tabular-nums">{value}</span>
    </div>
  );
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Finish workout"
      description="Check the details, then save."
      className="md:max-w-xl"
      footer={
        <div className="grid gap-2">
          {error ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <Button type="button" className="h-12 text-base" onClick={onSave} disabled={saving} aria-busy={saving}>
            {saving ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : null} Save workout
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 pb-2">
        <div className="grid gap-1.5">
          <label htmlFor="finish-title" className="text-body font-medium">
            Workout name
          </label>
          <Input id="finish-title" value={title} onChange={(e) => onTitle(e.target.value)} maxLength={80} className="h-12 text-base" />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="finish-description" className="text-body font-medium">
            How was it? <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea id="finish-description" value={description} onChange={(e) => onDescription(e.target.value)} rows={2} maxLength={1000} className="text-base" placeholder="Anything worth remembering" />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Time", describeWorkoutTime(elapsedSeconds))}
          {stat("Sets", String(totals.sets))}
          {stat("Volume", totals.volumeKg > 0 ? `${nf.format(totals.volumeKg)} kg` : "–")}
          {stat("Reps", String(totals.reps))}
        </div>

        {requests}

        {livePrs.length > 0 ? (
          <section aria-labelledby="finish-prs" className="grid gap-2 rounded-2xl bg-brand-soft p-4">
            <h3 id="finish-prs" className="flex items-center gap-2 text-body font-semibold text-brand-soft-foreground">
              <TrophyIcon className="size-4" aria-hidden /> Personal bests today
            </h3>
            <ul className="grid gap-1 text-body">
              {livePrs.map((p) => (
                <li key={`${p.name}-${p.pr.type}`}>
                  <span className="font-medium">{p.name}</span>: {describePr(p.pr.type, p.pr.value)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {muscles.length > 0 ? (
          <section aria-labelledby="finish-muscles" className="grid gap-2">
            <h3 id="finish-muscles" className="text-body font-semibold">
              What you worked
            </h3>
            <MuscleBars muscles={muscles} />
          </section>
        ) : null}

        {mediaCount > 0 ? <p className="text-caption text-muted-foreground">{mediaCount} photo{mediaCount === 1 ? "" : "s"} or video{mediaCount === 1 ? "" : "s"} attached. Only you and your coach can see them.</p> : null}

        <div className="grid gap-1.5">
          <label htmlFor="finish-notes" className="text-body font-medium">
            Notes for your coach <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea id="finish-notes" value={notes} onChange={(e) => onNotes(e.target.value)} rows={3} maxLength={2000} className="text-base" placeholder="Felt strong, shoulder was a bit tight on the last set…" />
        </div>
      </div>
    </BottomSheet>
  );
}
