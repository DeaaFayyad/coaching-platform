"use client";

import { CheckCircle2Icon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveQuickLog } from "@/lib/actions/honest";
import { formatWeekdayDM } from "@/lib/format/au";
import { LOG_REASON_LABELS, LOG_REASONS, LOG_STATE_LABELS, LOG_STATES, MAX_QUICK_NOTE, type LogReason, type LogState, type Visibility } from "@/lib/honest/constants";
import type { ReleaseMode } from "@/lib/honest/release";
import type { SupportLevel } from "@/lib/safety/support";
import { ChipGroup, ChoiceGroup } from "./choice-group";
import { SupportCard } from "./support-card";
import { VisibilityChoice } from "./visibility-choice";

export interface DayLog {
  id: string;
  training: LogState | null;
  nutrition: LogState | null;
  reasons: LogReason[];
  note: string | null;
  visibility: Visibility;
  /** Shared and already readable by the coach: part of the record now. */
  locked: boolean;
}

interface Props {
  today: string;
  yesterday: string;
  /** What is already saved for those two days. */
  saved: Record<string, DayLog | undefined>;
  coachName: string;
  release: ReleaseMode;
}

const STATE_OPTIONS = LOG_STATES.map((s) => ({ value: s, label: LOG_STATE_LABELS[s] }));
const REASON_OPTIONS = LOG_REASONS.map((r) => ({ value: r, label: LOG_REASON_LABELS[r] }));

/** Ten seconds: how training and food went, why if it was hard, and who may read it. An off day is information, never a mark. */
export function QuickLogForm({ today, yesterday, saved, coachName, release }: Props) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const start = saved[date];
  const [training, setTraining] = useState<LogState | null>(start?.training ?? null);
  const [nutrition, setNutrition] = useState<LogState | null>(start?.nutrition ?? null);
  const [reasons, setReasons] = useState<LogReason[]>(start?.reasons ?? []);
  const [note, setNote] = useState(start?.note ?? "");
  const [visibility, setVisibility] = useState<Visibility>(start?.visibility ?? "coach");
  const [pending, startSave] = useTransition();
  const [done, setDone] = useState<{ id: string; support: SupportLevel; visibility: Visibility } | null>(null);

  function pickDate(next: string) {
    const s = saved[next];
    setDate(next);
    setTraining(s?.training ?? null);
    setNutrition(s?.nutrition ?? null);
    setReasons(s?.reasons ?? []);
    setNote(s?.note ?? "");
    setVisibility(s?.visibility ?? "coach");
    setDone(null);
  }

  const locked = saved[date]?.locked ?? false;
  const first = coachName.split(/\s+/)[0] || "your coach";
  const hard = training === "off" || training === "mostly" || nutrition === "off" || nutrition === "mostly";
  const ready = training !== null || nutrition !== null;

  function save() {
    startSave(async () => {
      const res = await callAction(saveQuickLog({ log_date: date, training, nutrition, reasons: hard ? reasons : [], note: note.trim() || null, visibility }));
      if (!res) return;
      setDone({ id: res.data.id, support: res.data.support, visibility });
      router.refresh();
    });
  }

  if (done) {
    return (
      <div className="grid gap-4">
        <div className="flex items-start gap-3 rounded-2xl border p-4">
          <CheckCircle2Icon className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
          <div className="grid gap-1">
            <p className="font-semibold">Logged. Thanks for being straight about it.</p>
            <p className="text-sm text-muted-foreground">That is exactly what helps {first} help you. Nothing about a day like this changes your progress.</p>
          </div>
        </div>
        {done.support ? <SupportCard level={done.support} coachName={coachName} offer={done.visibility === "private" ? { source: "quick_log", id: done.id } : undefined} /> : null}
        <div className="flex gap-3">
          <Link href="/client" className="inline-flex h-12 flex-1 items-center justify-center rounded-lg bg-primary px-4 text-base font-medium text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Back to today
          </Link>
          <Button type="button" variant="outline" className="h-12" onClick={() => setDone(null)}>
            Change it
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !locked) save();
      }}
    >
      <ChoiceGroup
        label="Which day"
        columns={2}
        value={date}
        onChange={pickDate}
        options={[
          { value: today, label: "Today", hint: formatWeekdayDM(today) },
          { value: yesterday, label: "Yesterday", hint: formatWeekdayDM(yesterday) },
        ]}
      />

      {locked ? (
        <p className="rounded-xl border bg-muted/50 p-3 text-sm">You shared this day with {first}, so it&apos;s part of the record now and can&apos;t be changed. Tomorrow is a fresh page.</p>
      ) : null}

      <fieldset disabled={locked} className="grid gap-5 disabled:opacity-60">
        <div className="grid gap-2">
          <Label className="text-base">Training</Label>
          <ChoiceGroup label="How training went" value={training} onChange={setTraining} options={STATE_OPTIONS} />
        </div>
        <div className="grid gap-2">
          <Label className="text-base">Food</Label>
          <ChoiceGroup label="How eating went" value={nutrition} onChange={setNutrition} options={STATE_OPTIONS} />
        </div>

        {hard ? (
          <div className="grid gap-2">
            <Label className="text-base">What got in the way? (optional)</Label>
            <ChipGroup label="Reasons" options={REASON_OPTIONS} value={reasons} onChange={setReasons} max={5} />
          </div>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor="quick-note" className="text-base">
            Anything to add? (optional)
          </Label>
          <Textarea id="quick-note" value={note} maxLength={MAX_QUICK_NOTE} rows={3} onChange={(e) => setNote(e.target.value)} className="min-h-24 text-base" placeholder="A line or two is plenty" />
          <p className="flex justify-between text-xs text-muted-foreground">
            <span>Tip: tap the microphone on your keyboard to say it out loud.</span>
            <span>
              {note.length}/{MAX_QUICK_NOTE}
            </span>
          </p>
        </div>

        <VisibilityChoice value={visibility} onChange={setVisibility} coachName={coachName} release={release} idPrefix="quick" />
      </fieldset>

      <div className="grid gap-2">
        <Button type="submit" className="h-12 text-base" disabled={!ready || locked || pending} aria-busy={pending}>
          {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null} Save
        </Button>
        <p className="text-center text-xs text-muted-foreground">An off day changes nothing: no streak, no score. It only helps {first} help you.</p>
      </div>
    </form>
  );
}
