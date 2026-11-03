"use client";

import { MessageSquarePlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addVideoNote, deleteVideoNote } from "@/lib/actions/requests";
import { formatDuration } from "@/lib/training/exercise-types";

type Note = { id: string; at: number; body: string };

/**
 * A form-check video with notes pinned to moments in it. The coach pauses, writes what they see, and the note is saved at that
 * second; everyone can tap a note to jump to it. The client reads the same notes with the review. Videos play in the browser's own
 * player, so captions, speed and full screen are the ones the device already has.
 */
export function AnnotatedVideo({ submissionId, url, poster, label, initial, canAnnotate }: { submissionId: string; url: string; poster: string | null; label: string; initial: Note[]; canAnnotate: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [notes, setNotes] = useState<Note[]>(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [pending, start] = useTransition();

  const seek = (at: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = at;
    void v.play().catch(() => undefined);
  };

  const save = () =>
    start(async () => {
      setError(null);
      const at = video.current?.currentTime ?? now;
      const res = await addVideoNote({ submission_id: submissionId, at_seconds: at, body: text });
      if (!res.ok) return setError(res.fieldErrors?.body?.[0] ?? res.message);
      setNotes((all) => [...all, res.data as Note].sort((a, b) => a.at - b.at));
      setText("");
    });

  return (
    <div className="grid gap-3">
      <video ref={video} controls playsInline preload="metadata" poster={poster ?? undefined} aria-label={label} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} className="max-h-[70dvh] w-full rounded-xl bg-black">
        <source src={url} />
        Your browser can&apos;t play this video.
      </video>

      {canAnnotate ? (
        <div className="grid gap-2 rounded-xl border p-3">
          <label htmlFor={`note-${submissionId}`} className="text-body font-medium">
            Add a note at <span className="tabular-nums">{formatDuration(now)}</span>
          </label>
          <Input id={`note-${submissionId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Hips rise first here. Try driving the chest up." className="h-11 text-base" />
          {error ? (
            <p role="alert" className="text-caption text-destructive">
              {error}
            </p>
          ) : null}
          <Button type="button" className="h-11 w-fit" disabled={pending || text.trim() === ""} onClick={save}>
            <MessageSquarePlusIcon aria-hidden /> Add note
          </Button>
        </div>
      ) : null}

      {notes.length > 0 ? (
        <ol aria-label="Notes on this video" className="grid gap-1.5">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 rounded-xl bg-muted/60 p-2.5">
              <button type="button" onClick={() => seek(n.at)} className="shrink-0 rounded-md bg-card px-2 py-1 text-caption font-medium tabular-nums outline-none ring-1 ring-foreground/10 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Jump to ${formatDuration(n.at)}`}>
                {formatDuration(n.at)}
              </button>
              <p className="min-w-0 flex-1 whitespace-pre-wrap text-body">{n.body}</p>
              {canAnnotate ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove the note at ${formatDuration(n.at)}`}
                  onClick={() =>
                    start(async () => {
                      const res = await deleteVideoNote({ note_id: n.id });
                      if (!res.ok) return void toast.error(res.message);
                      setNotes((all) => all.filter((x) => x.id !== n.id));
                    })
                  }
                >
                  <Trash2Icon aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
