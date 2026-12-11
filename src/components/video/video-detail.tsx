"use client";

import { Loader2Icon, SendIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkVideoStatus, keepVideo, publishVideo, removeVideo } from "@/lib/actions/video";

/** Waits for the provider, asking now and then (a webhook may not be able to reach a laptop). */
export function useWhileProcessing(videoId: string, status: string) {
  const router = useRouter();
  useEffect(() => {
    if (status !== "uploading" && status !== "processing") return;
    let stopped = false;
    let wait = 2000;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const result = await checkVideoStatus({ video_id: videoId }).catch(() => null);
      if (stopped) return;
      if (result?.ok && result.data.status !== status) return router.refresh();
      wait = Math.min(wait * 1.5, 20_000);
      timer = setTimeout(ask, wait);
    };
    timer = setTimeout(ask, wait);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [videoId, status, router]);
}

/** The sender's controls for one video: its words, publishing, and deleting. */
export function VideoControls({ videoId, status, title, note, mine, clientName, backHref }: { videoId: string; status: string; title: string; note: string; mine: boolean; clientName: string; backHref: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [words, setWords] = useState({ title, note });
  const firstName = clientName.split(/\s+/)[0];
  const published = status === "published";
  const dirty = words.title !== title || words.note !== note;
  useWhileProcessing(videoId, status);

  const publish = () =>
    start(async () => {
      const done = await callAction(publishVideo({ video_id: videoId, title: words.title, note: words.note }));
      if (done) router.refresh();
    });

  return (
    <div className="grid gap-3">
      {status === "uploading" || status === "processing" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon className="size-4 animate-spin" aria-hidden /> Getting it ready to play…
        </p>
      ) : null}
      {status === "failed" ? <p role="alert" className="text-sm text-destructive">This one couldn&apos;t be processed. If it&apos;s still on the device you recorded it on, you can send it again from the recording page.</p> : null}
      {mine ? (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="title">Title</Label>
            <Input id="title" value={words.title} maxLength={120} onChange={(e) => setWords((w) => ({ ...w, title: e.target.value }))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="note">Written note</Label>
            <Textarea id="note" value={words.note} maxLength={2000} rows={3} onChange={(e) => setWords((w) => ({ ...w, note: e.target.value }))} />
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {mine && status === "ready" ? (
          <Button type="button" onClick={publish} disabled={busy}>
            <SendIcon aria-hidden /> Publish to {firstName}
          </Button>
        ) : null}
        {mine && published && dirty ? (
          <Button type="button" onClick={publish} disabled={busy}>
            Save changes
          </Button>
        ) : null}
        <DeleteVideo videoId={videoId} backHref={backHref} />
      </div>
    </div>
  );
}

/** Removes a video for both people, after asking. */
export function DeleteVideo({ videoId, backHref, description = "It's removed for both of you, along with its captions and comments. This can't be undone." }: { videoId: string; backHref: string; description?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" className="w-fit">
          <Trash2Icon aria-hidden /> Delete video
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this video?</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() =>
              start(async () => {
                if (await callAction(removeVideo({ video_id: videoId }), { success: "Video deleted" })) router.push(backHref);
              })
            }
          >
            Delete it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** When this video will be removed, and the choice to keep it longer. */
export function KeepVideo({ videoId, untilText, warn }: { videoId: string; untilText: string; warn: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span className={warn ? "font-medium text-foreground" : undefined}>Kept until {untilText}, then removed for both of you.</span>
      {warn ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            start(async () => {
              if (await callAction(keepVideo({ video_id: videoId }), { success: "Kept for another year" })) router.refresh();
            })
          }
        >
          Keep it another year
        </Button>
      ) : null}
    </p>
  );
}
