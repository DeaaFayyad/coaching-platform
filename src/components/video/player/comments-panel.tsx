"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addVideoComment, deleteVideoComment } from "@/lib/actions/video";
import type { WatchData } from "@/lib/data/video-watch";
import { clockTime } from "@/lib/video/vtt";

/** Comments pinned to a moment, between the coach and this client. */
export function CommentsPanel({ videoId, comments, time, onSeek, canComment }: { videoId: string; comments: WatchData["comments"]; time(): number; onSeek(seconds: number): void; canComment: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  /** The moment being commented on: fixed when typing starts, so it doesn't drift while the video plays. */
  const [at, setAt] = useState<number | null>(null);
  const [busy, start] = useTransition();

  const post = () =>
    start(async () => {
      if (await callAction(addVideoComment({ video_id: videoId, t_s: at ?? time(), body }))) {
        setBody("");
        setAt(null);
        router.refresh();
      }
    });

  return (
    <div className="grid gap-3">
      {comments.length === 0 ? <p className="text-sm text-muted-foreground">No comments yet.</p> : null}
      <ul className="grid max-h-72 gap-2 overflow-y-auto">
        {comments.map((c) => (
          <li key={c.id} className="flex items-start gap-2 text-sm">
            <button type="button" onClick={() => onSeek(c.tS)} aria-label={`Go to ${clockTime(c.tS)}`} className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              {clockTime(c.tS)}
            </button>
            <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              <span className="font-medium">{c.author}</span> {c.body}
            </p>
            {c.mine ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Delete your comment"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    if (await callAction(deleteVideoComment({ comment_id: c.id }))) router.refresh();
                  })
                }
              >
                <Trash2Icon aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canComment ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) post();
          }}
        >
          <Textarea
            value={body}
            rows={2}
            maxLength={1000}
            aria-label="Add a comment"
            placeholder="Add a comment at this moment"
            onFocus={() => setAt((v) => v ?? time())}
            onBlur={() => setAt((v) => (body.trim() ? v : null))}
            onChange={(e) => setBody(e.target.value)}
          />
          <Button type="submit" size="sm" className="w-fit" disabled={busy || !body.trim()}>
            {at === null ? "Comment" : `Comment at ${clockTime(at)}`}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
