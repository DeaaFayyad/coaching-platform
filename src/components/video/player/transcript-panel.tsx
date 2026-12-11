"use client";

import { CopyIcon, DownloadIcon, PencilIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveTranscript } from "@/lib/actions/video";
import { plural } from "@/lib/format/plural";
import { clockTime, cueAt, parseVtt, type Cue } from "@/lib/video/vtt";
import { cn } from "@/lib/utils";

function Marked({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded bg-primary/25 text-inherit">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

/** The words of the video, in time: click a line to go there, search, copy, download, and (for the coach) correct. */
export function TranscriptPanel({ videoId, vtt, time, onSeek, canEdit, canDownload }: { videoId: string; vtt: string; time: number; onSeek(seconds: number): void; canEdit: boolean; canDownload: boolean }) {
  const router = useRouter();
  const cues = useMemo(() => parseVtt(vtt), [vtt]);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Cue[] | null>(null);
  const [saving, start] = useTransition();
  const list = useRef<HTMLOListElement>(null);
  const active = cueAt(cues, time);
  const found = query.trim() ? cues.map((c, i) => ({ c, i })).filter(({ c }) => c.text.toLowerCase().includes(query.trim().toLowerCase())) : cues.map((c, i) => ({ c, i }));
  const plain = () => cues.map((c) => `${clockTime(c.start)}  ${c.text}`).join("\n");

  // Follows along inside its own box (never scrolling the page), unless someone is searching or correcting.
  useEffect(() => {
    if (query || draft) return;
    const box = list.current;
    const line = box?.querySelector<HTMLElement>(`[data-cue="${active}"]`);
    if (box && line && (line.offsetTop < box.scrollTop || line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = line.offsetTop - box.clientHeight / 3;
  }, [active, query, draft]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(plain());
      toast.success("Transcript copied");
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([plain()], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "transcript.txt";
    link.click();
    URL.revokeObjectURL(url);
  }
  const save = () =>
    start(async () => {
      if (draft && (await callAction(saveTranscript({ video_id: videoId, cues: draft }), { success: "Transcript saved" }))) {
        setDraft(null);
        router.refresh();
      }
    });

  if (draft) {
    return (
      <div className="grid gap-2">
        <ol className="grid max-h-96 gap-2 overflow-y-auto pr-1">
          {draft.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground">{clockTime(c.start)}</span>
              <Input value={c.text} maxLength={500} aria-label={`Words at ${clockTime(c.start)}`} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            </li>
          ))}
        </ol>
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={save} disabled={saving}>
            Save
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)} disabled={saving}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the transcript" aria-label="Search the transcript" />
      <p className="sr-only" role="status">
        {query.trim() ? `${plural(found.length, "matching line")}` : ""}
      </p>
      <ol ref={list} className="relative grid max-h-80 content-start gap-0.5 overflow-y-auto">
        {found.map(({ c, i }) => (
          <li key={i} data-cue={i}>
            <button type="button" aria-current={i === active ? "true" : undefined} onClick={() => onSeek(c.start)} className={cn("flex w-full gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", i === active && "bg-primary/10")}>
              <span className="w-10 shrink-0 tabular-nums text-muted-foreground">{clockTime(c.start)}</span>
              <span>
                <Marked text={c.text} query={query.trim()} />
              </span>
            </button>
          </li>
        ))}
        {found.length === 0 ? <li className="px-2 py-1.5 text-sm text-muted-foreground">Nothing matches.</li> : null}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
          <CopyIcon aria-hidden /> Copy
        </Button>
        {canDownload ? (
          <Button type="button" size="sm" variant="outline" onClick={download}>
            <DownloadIcon aria-hidden /> Download
          </Button>
        ) : null}
        {canEdit ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setDraft(cues)}>
            <PencilIcon aria-hidden /> Correct it
          </Button>
        ) : null}
      </div>
    </div>
  );
}
