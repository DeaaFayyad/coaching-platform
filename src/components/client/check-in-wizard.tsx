"use client";

import { ArrowLeftIcon, ArrowRightIcon, CameraIcon, CheckIcon, Loader2Icon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { registerPhoto } from "@/lib/actions/progress";
import { submitCheckIn } from "@/lib/actions/checkins";
import { MAX_TEXT_ANSWER, METRIC_RANGES, SCALE_DEFAULTS, type AnswerInput, type Question } from "@/lib/checkins/types";
import { parseNumberText, sanitiseNumberText } from "@/lib/checkins/number-input";
import { validateAnswers } from "@/lib/checkins/validate";
import { PHOTO_BUCKET } from "@/lib/data/progress-constants";
import { ImageError, reencodeImage } from "@/lib/images/reencode";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

interface Props {
  checkInId: string;
  clientId: string;
  coachName: string;
  questions: Question[];
  today: string;
  /** Answers the app already knows (this week's weigh-in), used only when there is no saved draft on this device. */
  initialAnswers?: Answers;
}

type Answers = Record<string, AnswerInput>;
interface Draft {
  answers: Answers;
  step: number;
}

const draftKey = (id: string) => `checkin-draft:${id}`;

/** Drafts live only on this device (never on the server), so a coach never sees half-finished answers. */
function loadDraft(id: string, initialAnswers: Answers = {}): Draft {
  try {
    const raw = window.localStorage.getItem(draftKey(id));
    if (raw) {
      const parsed = JSON.parse(raw) as Draft;
      if (parsed && typeof parsed.step === "number" && parsed.answers && typeof parsed.answers === "object") return parsed;
    }
  } catch {
    // storage blocked or corrupt: start fresh
  }
  return { answers: initialAnswers, step: 0 };
}

function saveDraft(id: string, draft: Draft) {
  try {
    window.localStorage.setItem(draftKey(id), JSON.stringify(draft));
  } catch {
    // private mode / quota: the check-in still works, it just won't survive a reload
  }
}

function clearDraft(id: string) {
  try {
    window.localStorage.removeItem(draftKey(id));
  } catch {
    // ignore
  }
}

function hasValue(a: AnswerInput | undefined): boolean {
  if (!a) return false;
  return (a.value_number ?? null) !== null || (a.value_bool ?? null) !== null || !!a.photo_id || (typeof a.value_text === "string" && a.value_text.trim() !== "");
}

function describe(q: Question, a: AnswerInput | undefined): string {
  if (!hasValue(a)) return "Skipped";
  const answer = a as AnswerInput;
  if (q.type === "scale") return `${answer.value_number} out of ${q.config.max ?? SCALE_DEFAULTS.max}`;
  if (q.type === "number") return `${answer.value_number}${q.config.unit ? ` ${q.config.unit}` : ""}`;
  if (q.type === "yes_no") return answer.value_bool ? "Yes" : "No";
  if (q.type === "photo") return "Photo added";
  return answer.value_text ?? "";
}

export function CheckInWizard({ checkInId, clientId, coachName, questions, today, initialAnswers }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => loadDraft(checkInId, initialAnswers));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, startSubmit] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  const total = questions.length;
  const step = Math.min(draft.step, total); // total = the review screen
  const q = step < total ? questions[step] : null;

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  function update(next: Partial<Draft>) {
    setDraft((d) => {
      const merged = { ...d, ...next };
      saveDraft(checkInId, merged);
      return merged;
    });
  }

  function setAnswer(a: AnswerInput) {
    setErrors((e) => ({ ...e, [a.question_id]: "" }));
    update({ answers: { ...draft.answers, [a.question_id]: a } });
  }

  function go(to: number) {
    update({ step: Math.max(0, Math.min(total, to)) });
  }

  function next() {
    if (!q) return;
    const check = validateAnswers([q], draft.answers[q.id] ? [draft.answers[q.id]] : []);
    if (!check.ok) {
      setErrors((e) => ({ ...e, ...check.errors }));
      return;
    }
    go(step + 1);
  }

  function submit() {
    const given = Object.values(draft.answers);
    const check = validateAnswers(questions, given);
    if (!check.ok) {
      setErrors(check.errors);
      const first = questions.findIndex((x) => check.errors[x.id]);
      if (first >= 0) go(first);
      toast.error("A couple of answers need another look.");
      return;
    }
    startSubmit(async () => {
      const res = await callAction(submitCheckIn({ check_in_id: checkInId, answers: check.answers }));
      if (!res) return;
      clearDraft(checkInId);
      toast.success(`Sent to ${coachName}. Thanks!`);
      router.replace("/client");
      router.refresh();
    });
  }

  const answeredCount = questions.filter((x) => hasValue(draft.answers[x.id])).length;

  return (
    <div className="grid gap-5">
      <div className="grid gap-2" aria-live="polite">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{q ? `Question ${step + 1} of ${total}` : "Review"}</span>
          <span>{answeredCount} answered</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step} aria-label="Check-in progress">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(Math.min(step, total) / total) * 100}%` }} />
        </div>
      </div>

      {q ? (
        <section aria-labelledby="question-title" className="grid gap-4 rounded-2xl border p-4">
          <div className="grid gap-1">
            <h2 id="question-title" ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
              {q.label}
            </h2>
            {q.help ? <p className="text-sm text-muted-foreground">{q.help}</p> : null}
            {!q.required ? <p className="text-xs text-muted-foreground">Optional</p> : null}
          </div>
          <QuestionInput q={q} value={draft.answers[q.id]} onChange={setAnswer} clientId={clientId} today={today} error={errors[q.id]} />
          {errors[q.id] ? (
            <p role="alert" className="text-sm text-destructive">
              {errors[q.id]}
            </p>
          ) : null}
        </section>
      ) : (
        <section aria-labelledby="review-title" className="grid gap-4 rounded-2xl border p-4">
          <h2 id="review-title" ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
            Ready to send?
          </h2>
          <p className="text-sm text-muted-foreground">{coachName} will read this. Tap an answer to change it.</p>
          <ul className="grid divide-y">
            {questions.map((x, i) => (
              <li key={x.id}>
                <button type="button" onClick={() => go(i)} className="grid w-full gap-0.5 py-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  <span className="text-sm text-muted-foreground">{x.label}</span>
                  {x.required && !hasValue(draft.answers[x.id]) ? (
                    <span className="font-medium text-destructive">Needs an answer</span>
                  ) : (
                    <span className={cn("line-clamp-2 break-words font-medium", !hasValue(draft.answers[x.id]) && "text-muted-foreground")}>{describe(x, draft.answers[x.id])}</span>
                  )}
                  {errors[x.id] ? <span className="text-sm text-destructive">{errors[x.id]}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" className="h-12 px-4 text-base" onClick={() => go(step - 1)} disabled={step === 0 || submitting}>
          <ArrowLeftIcon aria-hidden /> Back
        </Button>
        {q ? (
          <Button type="button" className="h-12 flex-1 text-base" onClick={next}>
            {!q.required && !hasValue(draft.answers[q.id]) ? "Skip" : "Next"} <ArrowRightIcon aria-hidden />
          </Button>
        ) : (
          <Button type="button" className="h-12 flex-1 text-base" onClick={submit} disabled={submitting} aria-busy={submitting}>
            {submitting ? <Loader2Icon className="animate-spin" aria-hidden /> : <CheckIcon aria-hidden />} Send check-in
          </Button>
        )}
      </div>
    </div>
  );
}

function QuestionInput({ q, value, onChange, clientId, today, error }: { q: Question; value: AnswerInput | undefined; onChange: (a: AnswerInput) => void; clientId: string; today: string; error?: string }) {
  switch (q.type) {
    case "scale": {
      const min = q.config.min ?? SCALE_DEFAULTS.min;
      const max = q.config.max ?? SCALE_DEFAULTS.max;
      const options = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      return (
        <div className="grid gap-2">
          <div role="radiogroup" aria-labelledby="question-title" className={cn("grid gap-2", options.length > 5 ? "grid-cols-5" : "grid-cols-5")}>
            {options.map((n) => {
              const selected = value?.value_number === n;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange({ question_id: q.id, value_number: n })}
                  className={cn(
                    "h-12 rounded-xl border text-lg font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {n}
                </button>
              );
            })}
          </div>
          {q.config.minLabel || q.config.maxLabel ? (
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>
                {min} · {q.config.minLabel}
              </span>
              <span>
                {q.config.maxLabel} · {max}
              </span>
            </div>
          ) : null}
        </div>
      );
    }
    case "number": {
      const range = q.config.linked_metric ? METRIC_RANGES[q.config.linked_metric] : null;
      return <NumberAnswer key={q.id} q={q} value={value} onChange={onChange} unit={q.config.unit ?? range?.unit} error={error} />;
    }
    case "yes_no":
      return (
        <div role="radiogroup" aria-labelledby="question-title" className="grid grid-cols-2 gap-3">
          {[
            { label: "Yes", v: true },
            { label: "No", v: false },
          ].map(({ label, v }) => {
            const selected = value?.value_bool === v;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange({ question_id: q.id, value_bool: v })}
                className={cn("h-14 rounded-xl border text-lg font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", selected ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                {label}
              </button>
            );
          })}
        </div>
      );
    case "text":
      return (
        <div className="grid gap-1">
          <Textarea
            aria-labelledby="question-title"
            rows={5}
            maxLength={MAX_TEXT_ANSWER}
            className="min-h-32 text-base"
            value={value?.value_text ?? ""}
            onChange={(e) => onChange({ question_id: q.id, value_text: e.target.value })}
          />
          <p className="text-right text-xs text-muted-foreground">
            {(value?.value_text ?? "").length}/{MAX_TEXT_ANSWER}
          </p>
        </div>
      );
    case "photo":
      return <PhotoInput q={q} value={value} onChange={onChange} clientId={clientId} today={today} />;
  }
}

function PhotoInput({ q, value, onChange, clientId, today }: { q: Question; value: AnswerInput | undefined; onChange: (a: AnswerInput) => void; clientId: string; today: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  function upload(file: File) {
    setError(null);
    start(async () => {
      try {
        const blob = await reencodeImage(file); // strips location and device metadata before it leaves the phone
        const path = `${clientId}/${crypto.randomUUID()}.jpg`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
        if (uploadError) {
          setError("The upload didn't work. Check your connection and try again.");
          return;
        }
        const res = await callAction(registerPhoto({ path, pose: "front", taken_on: today }));
        if (!res) {
          await supabase.storage.from(PHOTO_BUCKET).remove([path]);
          return;
        }
        setPreview(URL.createObjectURL(blob));
        onChange({ question_id: q.id, photo_id: res.data.id });
      } catch (e) {
        setError(e instanceof ImageError ? e.message : "We couldn't process that photo.");
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  }

  return (
    <div className="grid gap-3">
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={q.label} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      {value?.photo_id ? (
        <div className="flex items-center gap-3">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, nothing to optimise
            <img src={preview} alt="Your photo" className="size-24 rounded-lg object-cover" />
          ) : (
            <div className="flex size-24 items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground">Added</div>
          )}
          <div className="grid gap-2">
            <p className="text-sm font-medium">Photo added</p>
            <Button type="button" variant="outline" size="sm" onClick={() => onChange({ question_id: q.id })}>
              <XIcon aria-hidden /> Remove
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="h-14 text-base" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : <CameraIcon aria-hidden />} Take or choose a photo
        </Button>
      )}
      <p className="text-xs text-muted-foreground">Private to you and your coach. Location and device details are removed before upload.</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Holds the text as typed (see number-input.ts) and tells the wizard the parsed number alongside it. */
function NumberAnswer({ q, value, onChange, unit, error }: { q: Question; value: AnswerInput | undefined; onChange: (a: AnswerInput) => void; unit?: string; error?: string }) {
  const [text, setText] = useState(() => (value?.value_number == null ? "" : String(value.value_number)));
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          aria-labelledby="question-title"
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          className="h-14 w-full rounded-xl border border-input bg-transparent px-4 text-2xl font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          value={text}
          onChange={(e) => {
            const next = sanitiseNumberText(e.target.value);
            setText(next);
            onChange({ question_id: q.id, value_number: parseNumberText(next) });
          }}
        />
        {unit ? <span className="text-lg text-muted-foreground">{unit}</span> : null}
      </div>
      {q.config.linked_metric ? <p className="text-xs text-muted-foreground">This also updates your progress chart.</p> : null}
    </div>
  );
}
