"use client";

import { AlertTriangleIcon, BookmarkPlusIcon, CheckCircle2Icon, CircleIcon, DownloadIcon, Loader2Icon, PauseIcon, PlayIcon, RotateCcwIcon, SquareIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { clockTime } from "@/lib/video/vtt";
import { bubbleAtCorner, BUBBLE_SIZES, type CornerPosition } from "@/lib/video/recorder/formats";
import { downloadRecording } from "@/lib/video/recorder/local";
import { cn } from "@/lib/utils";
import { useRecorder, type Upload } from "./recorder-provider";

/** The strip along the bottom: the recording controls while recording, and how any uploads are going afterwards. */
export function RecordingBar({ nearLimit }: { nearLimit: boolean }) {
  const r = useRecorder();
  const [confirmRestart, setConfirmRestart] = useState(false);
  const active = r.phase === "recording" || r.phase === "paused";
  const firstName = r.target?.clientName.split(/\s+/)[0] ?? "";
  if (!active && r.uploads.length === 0) return null;

  return (
    <>
      {/* Keeps the end of the page clear of the bar. */}
      <div aria-hidden className="h-40" />
      <div className="fixed inset-x-0 bottom-0 z-40 grid justify-items-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* An earlier upload names its client, so it waits out of sight while a recording is on (it keeps uploading). */}
        {active ? null : r.uploads.map((u) => <UploadRow key={u.id} upload={u} />)}
        {active ? (
          <section aria-label="Recording" className="w-full max-w-xl overflow-hidden rounded-2xl border bg-background shadow-lg">
            <p className="flex items-center gap-2 bg-destructive px-3 py-1.5 text-sm font-medium text-white">
              <AlertTriangleIcon className="size-4 shrink-0" aria-hidden />
              Recording: only show {r.target?.clientName}&apos;s data
            </p>
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="flex items-center gap-2 text-lg font-semibold tabular-nums" role="timer" aria-label="Recorded time">
                <CircleIcon aria-hidden className={cn("size-3 fill-current", r.phase === "recording" ? "text-destructive motion-safe:animate-pulse" : "text-muted-foreground")} />
                {clockTime(r.seconds)}
              </span>
              {r.phase === "paused" ? <span className="text-sm text-muted-foreground">Paused</span> : null}
              <span className="ml-auto flex items-center gap-1">
                <Button type="button" variant="outline" size="sm" onClick={() => r.mark()} aria-keyshortcuts="m">
                  <BookmarkPlusIcon aria-hidden /> Mark moment
                </Button>
                {r.phase === "recording" ? (
                  <Button type="button" variant="outline" size="icon" aria-label="Pause" onClick={r.pause}>
                    <PauseIcon aria-hidden />
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="icon" aria-label="Resume" onClick={r.resume} disabled={r.blocked}>
                    <PlayIcon aria-hidden />
                  </Button>
                )}
                <Button type="button" variant="outline" size="icon" aria-label="Start again" onClick={() => (r.pause(), setConfirmRestart(true))} disabled={r.blocked}>
                  <RotateCcwIcon aria-hidden />
                </Button>
                <Button type="button" size="sm" onClick={() => void r.stop()}>
                  <SquareIcon aria-hidden /> Stop
                </Button>
              </span>
            </div>
            {r.engineMode === "screen_camera" ? <BubbleControls /> : null}
            {r.blocked ? (
              <p role="alert" className="border-t px-3 py-2 text-sm">
                Paused: this page isn&apos;t {firstName}&apos;s.{" "}
                <Link href={`/coach/clients/${r.target?.clientId}`} className="font-medium underline underline-offset-4">
                  Go back to {firstName}
                </Link>{" "}
                to carry on, or stop.
              </p>
            ) : nearLimit ? (
              <p role="status" className="border-t px-3 py-2 text-sm">
                Nearly at the limit: recording stops at {clockTime(r.target?.maxSeconds ?? 0)}.
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      <Dialog open={r.leavingTo !== null} onOpenChange={(open) => (open ? undefined : r.stay())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>You&apos;re leaving {firstName}&apos;s pages</DialogTitle>
            <DialogDescription>Recording is paused, so nothing from the other page is in it. It stays paused until you&apos;re back on {firstName}&apos;s pages.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={r.leave}>
              Open it, stay paused
            </Button>
            <Button type="button" onClick={r.stay}>
              Stay here
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmRestart} onOpenChange={setConfirmRestart}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start again?</DialogTitle>
            <DialogDescription>What you&apos;ve recorded so far is thrown away.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmRestart(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" onClick={() => (setConfirmRestart(false), void r.restart())}>
              Start again
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function UploadRow({ upload }: { upload: Upload }) {
  const r = useRecorder();
  const name = upload.side === "coach" ? upload.clientName.split(/\s+/)[0] : "your coach";
  const done = upload.state === "sent";
  const text =
    upload.state === "failed"
      ? `${upload.message ?? "The upload didn't get through."} Your recording is safe on this device.`
      : done
        ? upload.publish
          ? upload.status === "published"
            ? `Sent to ${name}.`
            : `Uploaded. It goes to ${name} as soon as it's processed.`
          : "Saved as a draft."
        : `Uploading: ${Math.round(upload.share * 100)}%`;

  async function fromDevice(then: "retry" | "download") {
    const found = await r.recordingFor(upload.id);
    if (!found) return void toast.error("That recording isn't on this device any more.");
    if (then === "download") downloadRecording(found.file, found.recording.createdAt);
    else void r.send({ ...found, clientName: upload.clientName, side: upload.side }, found.recording.choices ?? { publish: upload.publish, title: "", note: "", trimStartS: null, trimEndS: null });
  }

  return (
    <div role={upload.state === "failed" ? "alert" : "status"} className="flex w-full max-w-xl flex-wrap items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm shadow-lg">
      {upload.state === "sending" ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : done ? <CheckCircle2Icon className="size-4" aria-hidden /> : <AlertTriangleIcon className="size-4 text-destructive" aria-hidden />}
      <span className="min-w-0 flex-1">{text}</span>
      {upload.state === "failed" ? (
        <>
          <Button type="button" size="sm" onClick={() => void fromDevice("retry")}>
            Retry upload
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void fromDevice("download")}>
            <DownloadIcon aria-hidden /> Download my recording
          </Button>
        </>
      ) : null}
      {done && upload.videoId && upload.side === "coach" ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`/coach/videos/${upload.videoId}`}>View</Link>
        </Button>
      ) : null}
      {upload.state !== "sending" ? (
        <Button type="button" size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => r.dismissUpload(upload.id)}>
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

const CORNERS = [
  ["top-left", "Top left"],
  ["top-right", "Top right"],
  ["bottom-left", "Bottom left"],
  ["bottom-right", "Bottom right"],
] as const;

/**
 * Where the camera circle sits in the video. A small map of the frame rather than the circle itself, because a circle drawn
 * on the page would be recorded as well when this tab is the one being shared.
 */
function BubbleControls() {
  const r = useRecorder();
  const aspect = 16 / 9;
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    r.setBubble({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height, size: r.bubble.size });
  };
  return (
    <div className="flex flex-wrap items-center gap-3 border-t px-3 py-2">
      <div
        aria-hidden
        className="relative h-14 w-24 shrink-0 cursor-grab touch-none overflow-hidden rounded-md border bg-muted active:cursor-grabbing"
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), move(e))}
        onPointerMove={(e) => (e.buttons === 1 ? move(e) : undefined)}
      >
        <span className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${r.bubble.x * 100}%`, top: `${r.bubble.y * 100}%`, height: `${r.bubble.size * 100}%` }} />
      </div>
      <div className="grid flex-1 grid-cols-2 gap-2 text-sm sm:grid-cols-[1fr_auto]">
        <label className="flex items-center gap-2">
          <span className="sr-only">Camera circle position</span>
          <select className="h-9 w-full rounded-lg border border-input bg-background px-2" value="" onChange={(e) => r.setBubble(bubbleAtCorner(e.target.value as CornerPosition, r.bubble.size, aspect))}>
            <option value="" disabled>
              Move camera to
            </option>
            {CORNERS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="sr-only">Camera circle size</span>
          <select className="h-9 w-full rounded-lg border border-input bg-background px-2" value={r.bubble.size} onChange={(e) => r.setBubble({ ...r.bubble, size: Number(e.target.value) })}>
            <option value={BUBBLE_SIZES.small}>Small circle</option>
            <option value={BUBBLE_SIZES.medium}>Medium circle</option>
            <option value={BUBBLE_SIZES.large}>Large circle</option>
          </select>
        </label>
      </div>
    </div>
  );
}
