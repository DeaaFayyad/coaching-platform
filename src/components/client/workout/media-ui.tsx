"use client";

import { CameraIcon, ImageIcon, Loader2Icon, PlayIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { commentOnMedia, deleteSessionMedia } from "@/lib/actions/media";
import type { MediaCommentView, SessionMediaView } from "@/lib/data/session-media";
import { formatDateTime } from "@/lib/format/au";
import { MEDIA_LIMITS } from "@/lib/config";
import { MAX_ATTEMPTS, type QueueItem } from "@/lib/media/queue";
import { cn } from "@/lib/utils";
import type { useMediaQueue } from "./use-media-queue";
import { useConfirm } from "@/components/shared/confirm";

type Queue = ReturnType<typeof useMediaQueue>;

/** "Take a photo or video" (opens the camera) and "Choose from library". Everything is private: only you and your coach see it. */
export function AttachMedia({ queue, exerciseId, setNumber = null, compact = false }: { queue: Queue; exerciseId: string | null; setNumber?: number | null; compact?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) await queue.add(f, { exerciseId, setNumber });
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (library.current) library.current.value = "";
    }
  };
  const id = `media-${exerciseId ?? "session"}-${setNumber ?? 0}`;
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap gap-2">
        <input ref={camera} id={`${id}-camera`} type="file" accept="image/*,video/*" capture="environment" className="sr-only" aria-label="Take a photo or video" onChange={(e) => void pick(e.target.files)} />
        <input ref={library} id={`${id}-library`} type="file" accept="image/*,video/*" multiple className="sr-only" aria-label="Choose photos or videos from your library" onChange={(e) => void pick(e.target.files)} />
        <Button type="button" variant="outline" className={compact ? "h-11" : "h-12"} onClick={() => camera.current?.click()} disabled={busy}>
          {busy ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <CameraIcon aria-hidden />} Take photo or video
        </Button>
        <Button type="button" variant="ghost" className={compact ? "h-11" : "h-12"} onClick={() => library.current?.click()} disabled={busy}>
          <ImageIcon aria-hidden /> Choose from library
        </Button>
      </div>
      {queue.problem ? (
        <p role="alert" className="flex items-start justify-between gap-2 text-caption text-destructive">
          <span>{queue.problem}</span>
          <button type="button" onClick={queue.clearProblem} aria-label="Dismiss" className="shrink-0">
            <XIcon className="size-4" aria-hidden />
          </button>
        </p>
      ) : (
        <p className="text-micro text-muted-foreground">
          Private: only you and your coach. Videos up to {MEDIA_LIMITS.maxVideoSeconds} seconds. They upload in the background, even with no signal.
        </p>
      )}
    </div>
  );
}

const status = (i: QueueItem, online: boolean) => {
  if (i.status === "uploading") return `Uploading ${Math.round(i.progress * 100)}%`;
  if (i.status === "failed") return i.attempts >= MAX_ATTEMPTS ? `Couldn't upload: ${i.error ?? "something went wrong"}` : `Will retry: ${i.error ?? "connection problem"}`;
  return online ? "Waiting to upload" : "Saved on this phone. Will upload when you're back online.";
};

/** What is still on its way up: each with progress, and "Try again" / "Remove" when it needs a person. */
export function MediaQueueList({ queue, online }: { queue: Pick<Queue, "items" | "retry" | "discard">; online: boolean }) {
  if (queue.items.length === 0) return null;
  return (
    <ul aria-label="Uploads in progress" className="grid gap-2" aria-live="polite">
      {queue.items.map((i) => (
        <li key={i.id} className="grid gap-1.5 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2 text-body">
            <span className="flex items-center gap-2">
              {i.kind === "video" ? <PlayIcon className="size-4" aria-hidden /> : <ImageIcon className="size-4" aria-hidden />}
              {i.kind === "video" ? "Video" : "Photo"}
            </span>
            <span className="flex gap-1">
              {i.status === "failed" ? (
                <Button type="button" variant="outline" size="sm" onClick={() => queue.retry(i.id)}>
                  <RotateCcwIcon aria-hidden /> Try again
                </Button>
              ) : null}
              <Button type="button" variant="ghost" size="sm" onClick={() => queue.discard(i.id)} aria-label={`Remove this ${i.kind}`}>
                <XIcon aria-hidden /> Remove
              </Button>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(i.progress * 100)}>
            <div className={cn("h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none", i.status === "failed" && "bg-muted-foreground")} style={{ width: `${i.status === "queued" ? 4 : Math.max(4, i.progress * 100)}%` }} />
          </div>
          <p className="text-caption text-muted-foreground">{status(i, online)}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * The photos and videos of a workout, as thumbnails. Tap one to see it full size, read the comments on it and add your own.
 * The client can remove theirs; the coach can only comment. Links are short-lived and signed; nothing here is public.
 */
export function MediaGallery({ media, names, role, timeZone = "Australia/Sydney" }: { media: SessionMediaView[]; names: Record<string, string>; role: "coach" | "client"; timeZone?: string }) {
  const [items, setItems] = useState(media);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items.find((m) => m.id === openId) ?? null;
  if (items.length === 0) return null;
  const label = (m: SessionMediaView) => [m.kind === "video" ? "Video" : "Photo", m.exerciseId ? names[m.exerciseId] : null, m.setNumber ? `set ${m.setNumber}` : null].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="media-title" className="grid gap-2">
      <h2 id="media-title" className="text-headline">
        Photos and videos
      </h2>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {items.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => setOpenId(m.id)} aria-label={`Open ${label(m)}${m.kind === "video" && m.durationSeconds ? `, ${Math.round(m.durationSeconds)}s` : ""}${m.comments.length ? `, ${m.comments.length} comment${m.comments.length === 1 ? "" : "s"}` : ""}`} className="relative block aspect-square w-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              {m.thumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                <img src={m.thumbUrl} alt="" className="size-full object-cover" loading="lazy" />
              ) : (
                <span className="flex size-full items-center justify-center text-muted-foreground">{m.kind === "video" ? <PlayIcon className="size-6" aria-hidden /> : <ImageIcon className="size-6" aria-hidden />}</span>
              )}
              {m.kind === "video" ? (
                <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-micro text-white">
                  <PlayIcon className="size-3" aria-hidden /> {m.durationSeconds ? `${Math.round(m.durationSeconds)}s` : ""}
                </span>
              ) : null}
              {m.comments.length > 0 ? <span className="absolute right-1 top-1 rounded-full bg-primary px-1.5 text-micro font-semibold text-primary-foreground">{m.comments.length}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <MediaViewer
        key={openId ?? "none"}
        media={open}
        label={open ? label(open) : ""}
        role={role}
        timeZone={timeZone}
        onClose={() => setOpenId(null)}
        onComment={(id, c) => setItems((all) => all.map((m) => (m.id === id ? { ...m, comments: [...m.comments, c] } : m)))}
        onDeleted={(id) => {
          setItems((all) => all.filter((m) => m.id !== id));
          setOpenId(null);
        }}
      />
    </section>
  );
}

function MediaViewer({ media, label, role, timeZone, onClose, onComment, onDeleted }: { media: SessionMediaView | null; label: string; role: "coach" | "client"; timeZone: string; onClose: () => void; onComment: (id: string, c: MediaCommentView) => void; onDeleted: (id: string) => void }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  return (
    <BottomSheet open={media !== null} onOpenChange={(o) => !o && onClose()} title={label || "Photo or video"} description={media ? formatDateTime(media.createdAt, timeZone) : undefined} className="md:max-w-2xl">
      {media ? (
        <div className="grid gap-4 pb-2">
          {media.kind === "video" && media.url ? (
            <video controls playsInline preload="metadata" poster={media.thumbUrl ?? undefined} src={media.url} className="max-h-[60dvh] w-full rounded-xl bg-black" />
          ) : media.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
            <img src={media.url} alt={label} className="max-h-[60dvh] w-full rounded-xl object-contain" />
          ) : (
            <p className="text-body text-muted-foreground">This one isn&apos;t available right now. Try again in a moment.</p>
          )}
          {media.caption ? <p className="text-body">{media.caption}</p> : null}

          <section aria-labelledby="comments-title" className="grid gap-2">
            <h3 id="comments-title" className="text-body font-semibold">
              Comments
            </h3>
            {media.comments.length === 0 ? (
              <p className="text-caption text-muted-foreground">{role === "coach" ? "Say something specific: a cue, or what looked good." : "No comments yet."}</p>
            ) : (
              <ul className="grid gap-2">
                {media.comments.map((c) => (
                  <li key={c.id} className={cn("grid gap-0.5 rounded-xl p-3 text-body", c.authorRole === "coach" ? "bg-brand-soft" : "bg-muted")}>
                    <span className="text-caption text-muted-foreground">
                      {c.authorRole === "coach" ? "Your coach" : "You"} · {formatDateTime(c.createdAt, timeZone)}
                    </span>
                    {c.body}
                  </li>
                ))}
              </ul>
            )}
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                start(async () => {
                  const res = await commentOnMedia({ media_id: media.id, body: text });
                  if (!res.ok) return setError(res.fieldErrors?.body?.[0] ?? res.message);
                  onComment(media.id, res.data as MediaCommentView);
                  setText("");
                });
              }}
            >
              <label htmlFor="media-comment" className="sr-only">
                {role === "coach" ? "Comment on this" : "Reply"}
              </label>
              <Textarea id="media-comment" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} className="text-base" placeholder={role === "coach" ? "Comment for your client" : "Reply to your coach"} />
              {error ? (
                <p role="alert" className="text-caption text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap justify-between gap-2">
                <Button type="submit" className="h-11" disabled={pending || text.trim() === ""} aria-busy={pending}>
                  {role === "coach" ? "Send comment" : "Send reply"}
                </Button>
                {role === "client" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 text-destructive"
                    disabled={pending}
                    onClick={async () => {
                      if (!(await confirm({ title: "Remove this from your workout?", description: "It can't be undone.", confirmLabel: "Remove" }))) return;
                      start(async () => {
                        const res = await deleteSessionMedia({ media_id: media.id });
                        if (res.ok) onDeleted(media.id);
                        else toast.error(res.message);
                      });
                    }}
                  >
                    <Trash2Icon aria-hidden /> Remove
                  </Button>
                ) : null}
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </BottomSheet>
  );
}
