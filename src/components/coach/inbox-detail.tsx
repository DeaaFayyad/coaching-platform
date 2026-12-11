"use client";

import { AlertTriangleIcon, CheckIcon, FlagIcon, Loader2Icon, SendIcon, SparklesIcon, UndoIcon, VideoIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AiLabel, RatingButtons } from "@/components/ai/ai-bits";
import { AiBriefPanel } from "@/components/ai/brief-panel";
import { ToneHint } from "@/components/ai/tone-hint";
import { WeekStoryPanel, type WeekPanelProps } from "@/components/ai/week-story-panel";
import type { InboxAiProps } from "@/components/ai/types";
import { Sparkline } from "@/components/charts/sparkline";
import { callAction } from "@/components/shared/call-action";
import { Highlighted } from "@/components/shared/highlighted";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { draftReplyAction, rateInsightAction } from "@/lib/actions/ai";
import { resolveFlag, reviewCheckIn } from "@/lib/actions/checkins";
import { draftSource } from "@/lib/ai/provenance";
import { RequestButton } from "@/components/coach/requests/request-sheet";
import { sendMessage } from "@/lib/actions/messages";
import type { CheckInDetail } from "@/lib/data/checkins";
import { formatDMY, formatDateTime } from "@/lib/format/au";
import { SAFETY_COACH_NOTE, SAFETY_LABELS } from "@/lib/safety/screen";
import { cn } from "@/lib/utils";
import { FlagBadge, ReviewBadge } from "./review-badge";

interface Props {
  detail: CheckInDetail;
  timeZone: string;
  /** Where j/k/auto-advance go. */
  prevHref: string | null;
  nextHref: string | null;
  listHref: string;
  ai: InboxAiProps;
  /** The client's week as the coach can read it (rule-found patterns, anything worth a conversation). */
  week: WeekPanelProps | null;
  /** Opened from a flag on the dashboard: scroll to the words it matched. */
  fromFlag?: boolean;
  /** The review video for this check-in and any replies (rendered on the server). */
  videos?: React.ReactNode;
}

const trendLabel = (delta: number | null) => (delta === null ? "first answer" : delta === 0 ? "no change" : `${delta > 0 ? "up" : "down"} ${Math.abs(delta)}`);

export function InboxDetail({ detail, timeZone, prevHref, nextHref, listHref, ai, week, fromFlag = false, videos }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notes, setNotes] = useState(detail.coachNotes);
  const [reply, setReply] = useState("");
  const [alsoReview, setAlsoReview] = useState(detail.reviewStatus === "new");
  const replyBox = useRef<HTMLTextAreaElement>(null);
  /** The AI draft currently in the box (if any). It is only ever text for the coach to edit; nothing is sent until they press Send. */
  const [draft, setDraft] = useState<{ text: string; insightId: string | null; model: string } | null>(null);
  const [drafting, startDrafting] = useTransition();
  const submitted = detail.state === "submitted";

  function setStatus(review_status: "new" | "reviewed" | "needs_follow_up", advance = false) {
    start(async () => {
      const res = await callAction(reviewCheckIn({ id: detail.id, review_status, coach_notes: notes.trim() === detail.coachNotes.trim() ? undefined : notes }), {
        success: review_status === "reviewed" ? "Marked reviewed" : review_status === "needs_follow_up" ? "Marked for follow-up" : "Marked as new",
      });
      if (!res) return;
      if (advance && nextHref) router.push(nextHref);
      else router.refresh();
    });
  }

  function writeDraft(fresh: boolean) {
    startDrafting(async () => {
      const res = await callAction(draftReplyAction({ check_in_id: detail.id, fresh }));
      if (!res) return;
      const out = res.data;
      if (out.status !== "ok") return void toast.message(out.message);
      setDraft({ text: out.draft, insightId: out.insightId, model: "AI" });
      setReply(out.draft);
      replyBox.current?.focus();
    });
  }

  function sendReply() {
    const body = reply.trim();
    if (!body) return;
    start(async () => {
      const res = await callAction(sendMessage({ client_id: detail.clientId, body, draft_source: draftSource(draft?.text, body) ?? undefined }), { success: "Reply sent" });
      if (!res) return;
      setReply("");
      setDraft(null);
      if (alsoReview && submitted) {
        const done = await callAction(reviewCheckIn({ id: detail.id, review_status: "reviewed", coach_notes: notes.trim() === detail.coachNotes.trim() ? undefined : notes }));
        if (done && nextHref) {
          router.push(nextHref);
          return;
        }
      }
      router.refresh();
    });
  }

  // Keyboard: j/k move through the list, r marks reviewed and moves on, f flags for follow-up, m jumps to the reply box.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "j" && nextHref) router.push(nextHref);
      else if (e.key === "k" && prevHref) router.push(prevHref);
      else if (e.key === "r" && submitted) setStatus("reviewed", true);
      else if (e.key === "f" && submitted) setStatus("needs_follow_up", true);
      else if (e.key === "m") {
        e.preventDefault();
        replyBox.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // setStatus is recreated every render; the handler must see the latest notes and links.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextHref, prevHref, submitted, notes, detail.id, detail.coachNotes]);

  const openFlags = detail.flags.filter((f) => f.status === "open");
  /** The words to mark in the answers: only what the keyword check matched in this check-in's own text. */
  const marked = openFlags.filter((f) => f.via === "text").map((f) => f.matched);
  useEffect(() => {
    if (!fromFlag) return;
    document.querySelector("[data-flag-match]")?.scrollIntoView({ block: "center" });
  }, [fromFlag, detail.id]);

  return (
    <article aria-labelledby="detail-title" className="grid gap-4">
      <header className="grid gap-2">
        <Link href={listHref} className="text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden">
          ← Back to inbox
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="detail-title" className="text-xl font-semibold tracking-tight">
            <Link href={`/coach/clients/${detail.clientId}`} className="underline-offset-4 hover:underline">
              {detail.clientName}
            </Link>
          </h2>
          <ReviewBadge state={detail.state} status={detail.reviewStatus} />
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {submitted ? (
              <Button asChild size="sm">
                <Link href={`/coach/clients/${detail.clientId}/review?checkin=${detail.id}`}>
                  <VideoIcon aria-hidden /> Record review
                </Link>
              </Button>
            ) : null}
            <RequestButton clientId={detail.clientId} />
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {detail.formName} · due {formatDMY(detail.dueOn)}
          {detail.submittedAt ? ` · sent ${formatDateTime(detail.submittedAt, timeZone)}` : ""}
        </p>
      </header>

      {videos}

      {openFlags.map((f) => (
        <Alert key={f.id} variant="destructive">
          <AlertTriangleIcon aria-hidden />
          <AlertTitle className="flex flex-wrap items-center gap-2">
            Needs your personal attention <FlagBadge category={f.category} via={f.via} />
          </AlertTitle>
          <AlertDescription className="grid gap-2">
            <p className="text-foreground">{SAFETY_COACH_NOTE[f.category]}</p>
            {f.via === "ai" ? (
              <div className="grid gap-1.5 text-xs text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground">AI-detected.</span> Why the AI flagged it: {f.aiReason ?? "it didn't keep a reason for this one. Run the brief again below to see why."}
                </p>
                {f.aiExcerpt ? <blockquote className="border-l-2 pl-3 text-sm text-foreground">&ldquo;{f.aiExcerpt}&rdquo;</blockquote> : <p>No exact words were kept, so read the answers below. This is an automatic reading, not a judgement.</p>}
              </div>
            ) : null}
            {f.matched && f.via === "text" ? <p className="text-xs text-muted-foreground">Picked up from the words: &ldquo;{f.matched}&rdquo;. This is an automatic keyword check, not a judgement.</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => replyBox.current?.focus()}>
                Message {detail.clientName.split(" ")[0]}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    if (await callAction(resolveFlag({ id: f.id }), { success: "Flag resolved" })) router.refresh();
                  })
                }
              >
                I&apos;ve followed this up
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ))}
      {detail.flags.filter((f) => f.status === "resolved").length > 0 ? (
        <p className="text-xs text-muted-foreground">Resolved: {detail.flags.filter((f) => f.status === "resolved").map((f) => SAFETY_LABELS[f.category]).join(", ")}</p>
      ) : null}

      {submitted ? <AiBriefPanel key={detail.id} checkInId={detail.id} ai={ai} flagged={detail.flags.map((f) => f.category)} /> : null}

      {submitted && week ? (
        <WeekStoryPanel
          key={`week-${detail.id}`}
          checkInId={detail.id}
          firstName={detail.clientName.split(" ")[0]}
          week={week}
          onUseQuestion={(q) => {
            // Into the reply box for the coach to edit; never sent from here.
            setReply((r) => (r.trim() ? `${r.trimEnd()}\n\n${q}` : q));
            replyBox.current?.focus();
          }}
        />
      ) : null}

      {detail.state === "missed" ? (
        <Card>
          <CardContent className="pt-4 text-sm text-muted-foreground">
            {detail.clientName.split(" ")[0]} didn&apos;t send this check-in. A short, friendly nudge usually works better than a reminder.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Answers</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4">
              {detail.answers.map((a) => (
                <div key={a.questionId} className="grid gap-1">
                  <dt className="text-sm text-muted-foreground">{a.label}</dt>
                  <dd>
                    {a.type === "scale" && a.valueNumber !== null ? (
                      <span className="flex items-center gap-3">
                        <span className="text-lg font-semibold tabular-nums">
                          {a.valueNumber}
                          <span className="text-sm font-normal text-muted-foreground"> / {a.max}</span>
                        </span>
                        <span aria-hidden className="flex gap-0.5">
                          {Array.from({ length: a.max - a.min + 1 }, (_, i) => (
                            <span key={i} className={cn("h-2 w-2 rounded-full", a.min + i <= (a.valueNumber ?? 0) ? "bg-primary" : "bg-muted")} />
                          ))}
                        </span>
                      </span>
                    ) : a.type === "number" && a.valueNumber !== null ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold tabular-nums">
                          {a.valueNumber}
                          {a.unit ? <span className="text-sm font-normal text-muted-foreground"> {a.unit}</span> : null}
                        </span>
                        {a.linkedMetric ? <Badge variant="outline">Added to progress</Badge> : null}
                      </span>
                    ) : a.type === "yes_no" ? (
                      <Badge variant={a.valueBool ? "default" : "secondary"}>{a.valueBool ? "Yes" : "No"}</Badge>
                    ) : a.type === "photo" ? (
                      a.photoUrl ? (
                        <a href={a.photoUrl} target="_blank" rel="noopener noreferrer" className="inline-block">
                          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                          <img src={a.photoUrl} alt={`Progress photo from ${detail.clientName}`} className="max-h-72 rounded-lg object-cover" loading="lazy" />
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">Photo unavailable</span>
                      )
                    ) : (
                      <blockquote className="whitespace-pre-wrap break-words border-l-2 pl-3 text-sm">{a.valueText ? <Highlighted text={a.valueText} phrases={marked} /> : null}</blockquote>
                    )}
                  </dd>
                </div>
              ))}
              {detail.answers.length === 0 ? <p className="text-sm text-muted-foreground">No answers.</p> : null}
            </dl>
          </CardContent>
        </Card>
      )}

      {detail.trends.some((t) => t.points.length > 1) ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trends</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {detail.trends
                .filter((t) => t.points.length > 1)
                .map((t) => (
                  <li key={t.questionId} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{t.label}</span>
                    <Sparkline values={t.points.map((p) => p.value)} className="text-primary" />
                    <span className="w-28 text-right tabular-nums">
                      <span className="font-medium">{t.latest}</span>
                      <span className="block text-xs text-muted-foreground">{trendLabel(t.delta)}{t.baseline !== null ? ` · avg ${t.baseline}` : ""}</span>
                    </span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Reply</CardTitle>
          {ai.canDraft.ok ? (
            <Button type="button" variant="outline" size="sm" onClick={() => writeDraft(draft !== null)} disabled={drafting || busy} aria-busy={drafting}>
              {drafting ? <Loader2Icon className="animate-spin" aria-hidden /> : <SparklesIcon aria-hidden />} {draft ? "Draft again" : "Draft with AI"}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-3">
          <Label htmlFor="reply" className="sr-only">
            Reply to {detail.clientName}
          </Label>
          {!ai.canDraft.ok && ai.canDraft.message ? <p className="text-xs text-muted-foreground">{ai.canDraft.message}</p> : null}
          {draft ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <AiLabel /> This is a draft in your voice. Edit it, then press Send; nothing is sent until you do.
              {draft.insightId ? <RatingButtons rate={(rating) => rateInsightAction({ id: draft.insightId as string, rating })} /> : null}
            </p>
          ) : null}
          <Textarea id="reply" ref={replyBox} value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={4000} placeholder={`Write to ${detail.clientName.split(" ")[0]}…`} className="text-base" />
          <ToneHint text={reply} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            {submitted && detail.reviewStatus === "new" ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={alsoReview} onChange={(e) => setAlsoReview(e.target.checked)} className="size-4" /> Mark reviewed when I send
              </label>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" asChild>
                <Link href={`/coach/messages?client=${detail.clientId}`}>Open conversation</Link>
              </Button>
              <Button type="button" onClick={sendReply} disabled={busy || reply.trim() === ""} aria-busy={busy}>
                {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : <SendIcon aria-hidden />} Send
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {submitted ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your notes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Label htmlFor="notes" className="sr-only">
              Private notes
            </Label>
            <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={4000} placeholder="Only you can see these." className="text-base" />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => setStatus("reviewed", true)} disabled={busy}>
                <CheckIcon aria-hidden /> Mark reviewed <kbd className="ml-1 hidden rounded border px-1 text-xs lg:inline">r</kbd>
              </Button>
              <Button type="button" variant="outline" onClick={() => setStatus("needs_follow_up", true)} disabled={busy}>
                <FlagIcon aria-hidden /> Follow up <kbd className="ml-1 hidden rounded border px-1 text-xs lg:inline">f</kbd>
              </Button>
              {detail.reviewStatus !== "new" ? (
                <Button type="button" variant="ghost" onClick={() => setStatus("new")} disabled={busy}>
                  <UndoIcon aria-hidden /> Mark as new
                </Button>
              ) : null}
            </div>
            <p className="hidden text-xs text-muted-foreground lg:block">Shortcuts: j next · k previous · r reviewed · f follow up · m reply</p>
          </CardContent>
        </Card>
      ) : null}
    </article>
  );
}
