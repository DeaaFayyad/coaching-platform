"use client";

import { DownloadIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { downloadRecording } from "@/lib/video/recorder/local";
import { clockTime } from "@/lib/video/vtt";
import { useRecorder, type Take } from "./recorder-provider";

/** A just-made recording: watch it back, trim, name it, then publish or keep as a draft. Nothing is sent until asked. */
export function ReviewTake({ take, canTrim }: { take: Take; canTrim: boolean }) {
  const r = useRecorder();
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const length = take.recording.durationS;
  const [trim, setTrim] = useState({ start: 0, end: length });
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const firstName = take.clientName.split(/\s+/)[0];

  useEffect(() => {
    const next = URL.createObjectURL(take.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an object URL can only be made after mount, and must be freed with it
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [take.file]);

  /** Browsers leave the length out of a file they have just recorded; jumping past the end makes them work it out. */
  function findLength(el: HTMLVideoElement) {
    if (Number.isFinite(el.duration)) return;
    el.addEventListener("timeupdate", () => (el.currentTime = 0), { once: true });
    el.currentTime = 1e7;
  }

  const trimmed = trim.start > 0.5 || trim.end < length - 0.5;
  const send = (publish: boolean) => void r.send(take, { publish, title: title.trim(), note: note.trim(), trimStartS: trimmed ? trim.start : null, trimEndS: trimmed && trim.end < length - 0.5 ? trim.end : null });

  function setEdge(edge: "start" | "end", value: number) {
    setTrim((t) => (edge === "start" ? { start: Math.min(value, t.end - 1), end: t.end } : { start: t.start, end: Math.max(value, t.start + 1) }));
    if (video.current) video.current.currentTime = value;
  }

  return (
    <section aria-label="Your recording" className="grid gap-4">
      <h2 className="text-lg font-semibold">Check it, then send it</h2>
      {url ? <video ref={video} src={url} controls playsInline onLoadedMetadata={(e) => findLength(e.currentTarget)} className="aspect-video w-full rounded-xl bg-black" aria-label="Preview of your recording" /> : null}
      <p className="text-sm text-muted-foreground">Length {clockTime(trim.end - trim.start)}</p>

      {canTrim && length > 2 ? (
        <fieldset className="grid gap-2 rounded-xl border p-3">
          <legend className="px-1 text-sm font-medium">Trim the start and end</legend>
          {(["start", "end"] as const).map((edge) => (
            <label key={edge} className="grid grid-cols-[4rem_1fr_3.5rem] items-center gap-2 text-sm">
              <span>{edge === "start" ? "Start" : "End"}</span>
              <input type="range" min={0} max={length} step={0.5} value={trim[edge]} aria-valuetext={clockTime(trim[edge])} onChange={(e) => setEdge(edge, Number(e.target.value))} className="w-full accent-[var(--primary)]" />
              <span className="tabular-nums text-muted-foreground">{clockTime(trim[edge])}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {r.marks.length > 0 ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Chapters</legend>
          {r.marks.map((m, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{clockTime(m.atS)}</span>
              <Input value={m.label} maxLength={80} aria-label={`Name for the chapter at ${clockTime(m.atS)}`} placeholder={m.dataKind ? "From the data chip" : `What's this part about?`} onChange={(e) => r.setMarkLabel(i, e.target.value)} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove the chapter at ${clockTime(m.atS)}`} onClick={() => r.removeMark(i)}>
                <XIcon aria-hidden />
              </Button>
            </div>
          ))}
        </fieldset>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="video-title">Title (optional)</Label>
        <Input id="video-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Your week 6 review" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="video-note">Written note (optional)</Label>
        <Textarea id="video-note" value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="Shown under the video" />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => send(true)}>
          <SendIcon aria-hidden /> Publish to {firstName} now
        </Button>
        <Button type="button" variant="outline" onClick={() => send(false)}>
          Save as draft
        </Button>
        <Button type="button" variant="ghost" onClick={() => downloadRecording(take.file, take.recording.createdAt)}>
          <DownloadIcon aria-hidden /> Download
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost">
              <Trash2Icon aria-hidden /> Discard
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Discard this recording?</DialogTitle>
              <DialogDescription>It hasn&apos;t been uploaded, so there is no other copy.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="destructive" onClick={() => void r.discardTake()}>
                Discard it
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}
