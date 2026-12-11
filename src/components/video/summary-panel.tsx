"use client";

import { Loader2Icon, SparklesIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createHabit } from "@/lib/actions/habits";
import { createRequests } from "@/lib/actions/requests";
import { draftVideoSummary, saveVideoSummary } from "@/lib/actions/video";
import { clockTime } from "@/lib/video/vtt";

export interface SummaryPanelProps {
  videoId: string;
  clientId: string;
  firstName: string;
  videoTitle: string;
  /** Why AI can't run for this one, if it can't. */
  unavailable: string | null;
  /** `version` changes only when a new draft is written, so saving doesn't forget what has been sent from this one. */
  draft: { version: string; suggestedTitle: string; points: string[]; actions: string[]; approved: boolean } | null;
  chapters: { id: string; startS: number; title: string }[];
}

const shorten = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);

/** Writes the first draft once the transcript is there; the coach edits it and decides whether the client sees it. */
export function SummaryPanel(props: SummaryPanelProps) {
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState<string | null>(props.unavailable);
  const asked = useRef(false);

  const write = useCallback(
    async (fresh: boolean) => {
      setWriting(true);
      setMessage(null);
      const result = await callAction(draftVideoSummary({ video_id: props.videoId, fresh }));
      if (result?.data.status === "unavailable") setMessage(result.data.message);
      else if (result) router.refresh();
      setWriting(false);
    },
    [props.videoId, router],
  );

  const wanted = !props.draft && !props.unavailable;
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    queueMicrotask(() => void write(false));
  }, [wanted, write]);

  if (props.draft) return <Draft key={props.draft.version} {...props} draft={props.draft} writing={writing} message={message} onRewrite={() => void write(true)} />;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <SparklesIcon className="size-4" aria-hidden /> Summary and action items
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          {writing ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : null}
          {writing ? "Writing a draft from the transcript…" : (message ?? "No draft yet.")}
        </p>
        {!writing && !props.unavailable ? (
          <Button type="button" variant="outline" className="w-fit" onClick={() => void write(false)}>
            Write a draft
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

type Row = { key: number; text: string };

function Draft({ videoId, clientId, firstName, videoTitle, unavailable, draft, chapters, writing, message, onRewrite }: SummaryPanelProps & { draft: NonNullable<SummaryPanelProps["draft"]>; writing: boolean; message: string | null; onRewrite: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [title, setTitle] = useState(videoTitle || draft.suggestedTitle);
  const [points, setPoints] = useState(draft.points.join("\n"));
  const [actions, setActions] = useState<Row[]>(draft.actions.map((text, key) => ({ key, text })));
  const [marks, setMarks] = useState(chapters);
  const [sent, setSent] = useState<Record<number, string>>({});
  const next = useRef(draft.actions.length);

  const save = (show: boolean) =>
    start(async () => {
      const result = await callAction(
        saveVideoSummary({
          video_id: videoId,
          title: title.trim(),
          points: points.split("\n").map((p) => p.trim()).filter(Boolean),
          actions: actions.map((a) => a.text.trim()).filter(Boolean),
          chapters: marks.filter((c) => c.title.trim()).map((c) => ({ id: c.id, title: c.title.trim() })),
          show,
        }),
        { success: show ? `${firstName} can see it now` : draft.approved ? `Hidden from ${firstName}` : "Draft saved" },
      );
      if (result) router.refresh();
    });

  const asRequest = (row: Row) =>
    start(async () => {
      const text = row.text.trim();
      const result = await callAction(createRequests({ client_ids: [clientId], type: "custom", title: shorten(text, 120), instructions: text.length > 120 ? text : "", due_kind: "no_rush", reminder_mode: "today_screen" }), { success: `Request sent to ${firstName}` });
      if (result) setSent((s) => ({ ...s, [row.key]: "Sent as a request" }));
    });

  const asHabit = (row: Row) =>
    start(async () => {
      const form = new FormData();
      form.set("client_id", clientId);
      form.set("kind", "custom_check");
      form.set("name", shorten(row.text.trim(), 60));
      const result = await createHabit({ status: "idle" }, form).catch(() => null);
      if (result?.status !== "success") return void toast.error(result?.status === "error" ? result.message : "Something went wrong. Please try again.");
      setSent((s) => ({ ...s, [row.key]: "Added as a habit" }));
      toast.success(`Habit added for ${firstName}`);
    });

  const rows = Math.min(10, Math.max(4, points.split("\n").length + 1));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <SparklesIcon className="size-4" aria-hidden /> Summary and action items
          <Badge variant={draft.approved ? "secondary" : "outline"}>{draft.approved ? `Shown to ${firstName}` : "AI draft"}</Badge>
        </CardTitle>
        <CardDescription>
          Written with AI from the transcript. {draft.approved ? `${firstName} can see this.` : `Check it: ${firstName} sees it only after you approve.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="video-title">Video title</Label>
          <Input id="video-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          {title !== draft.suggestedTitle && draft.suggestedTitle ? (
            <p className="text-xs text-muted-foreground">
              Suggested: {draft.suggestedTitle}{" "}
              <button type="button" className="font-medium underline underline-offset-4" onClick={() => setTitle(draft.suggestedTitle)}>
                Use it
              </button>
            </p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="video-points">Summary, one point to a line</Label>
          <Textarea id="video-points" rows={rows} value={points} onChange={(e) => setPoints(e.target.value)} />
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">Action items</legend>
          {actions.length === 0 ? <p className="text-sm text-muted-foreground">None found in this video.</p> : null}
          {actions.map((row, i) => (
            <div key={row.key} className="grid gap-1.5 rounded-lg border p-2">
              <div className="flex gap-1">
                <Textarea rows={2} className="min-h-16" aria-label={`Action item ${i + 1}`} value={row.text} maxLength={160} onChange={(e) => setActions((all) => all.map((a) => (a.key === row.key ? { ...a, text: e.target.value } : a)))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove action item ${i + 1}`} onClick={() => setActions((all) => all.filter((a) => a.key !== row.key))}>
                  <XIcon aria-hidden />
                </Button>
              </div>
              {sent[row.key] ? (
                <p role="status" className="text-xs text-muted-foreground">
                  {sent[row.key]}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  <Button type="button" variant="outline" size="sm" disabled={busy || !row.text.trim()} onClick={() => asRequest(row)}>
                    Send as a request
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy || !row.text.trim()} onClick={() => asHabit(row)}>
                    Add as a habit
                  </Button>
                </div>
              )}
            </div>
          ))}
          {actions.length < 5 ? (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setActions((all) => [...all, { key: next.current++, text: "" }])}>
              Add an item
            </Button>
          ) : null}
        </fieldset>
        {marks.length > 0 ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">Suggested chapters</legend>
            {marks.map((c) => (
              <div key={c.id} className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{clockTime(c.startS)}</span>
                <Input aria-label={`Chapter at ${clockTime(c.startS)}`} value={c.title} maxLength={80} onChange={(e) => setMarks((all) => all.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove chapter at ${clockTime(c.startS)}`} onClick={() => setMarks((all) => all.filter((x) => x.id !== c.id))}>
                  <XIcon aria-hidden />
                </Button>
              </div>
            ))}
          </fieldset>
        ) : null}
        {message ? (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy || writing} onClick={() => save(true)}>
            {draft.approved ? "Save changes" : `Approve and show ${firstName}`}
          </Button>
          <Button type="button" variant="outline" disabled={busy || writing} onClick={() => save(false)}>
            {draft.approved ? `Hide from ${firstName}` : "Save draft"}
          </Button>
          {!unavailable ? (
            <Button type="button" variant="ghost" disabled={busy || writing} onClick={onRewrite}>
              {writing ? <Loader2Icon className="animate-spin" aria-hidden /> : null} Write it again
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
