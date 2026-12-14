"use client";

import { BarChart3Icon, ListTodoIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { saveWatchProgress } from "@/lib/actions/video";
import type { WatchData } from "@/lib/data/video-watch";
import { clockTime } from "@/lib/video/vtt";
import { cn } from "@/lib/utils";
import { CommentsPanel } from "./comments-panel";
import { TranscriptPanel } from "./transcript-panel";
import { VideoPlayer, type PlayerHandle } from "./video-player";

/** The player with everything around it, the same for coach and client; what each may change is passed in. */
export function Watch({ data, label, side, canComment, children }: { data: WatchData; label: string; side: "coach" | "client"; canComment: boolean; children?: React.ReactNode }) {
  const player = useRef<PlayerHandle>(null);
  const [time, setTime] = useState(0);
  const seek = useCallback((s: number) => player.current?.seek(s, true), []);
  const now = useCallback(() => player.current?.time() ?? 0, []);
  const videoId = data.id;
  const progress = useCallback((positionS: number, watchedS: number) => void saveWatchProgress({ video_id: videoId, position_s: positionS, watched_s: watchedS }), [videoId]);
  const transcript = data.transcript;
  const ready = transcript?.status === "ready" && transcript.vtt;
  const activeChapter = data.chapters.reduce((found, c, i) => (time >= c.startS ? i : found), -1);

  return (
    <div className="@container">
    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_22rem] @4xl:items-start">
      <div className="grid min-w-0 content-start gap-4">
        <VideoPlayer
          ref={player}
          videoId={videoId}
          label={label}
          media={data.media}
          durationS={data.durationS}
          captions={ready ? { vtt: transcript.vtt, language: transcript.language } : null}
          chapters={data.chapters}
          commentTimes={data.comments.map((c) => c.tS)}
          start={data.progress}
          allowDownload={side === "coach"}
          onTime={setTime}
          onProgress={progress}
        />
        {data.note ? <p className="whitespace-pre-wrap break-words rounded-xl border p-3 text-sm">{data.note}</p> : null}
        {data.summary && (data.summary.points.length > 0 || data.summary.actions.length > 0) ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Summary</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <ul className="grid list-disc gap-1 pl-5">
                {data.summary.points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              {data.summary.actions.length > 0 ? (
                <div className="grid gap-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <ListTodoIcon className="size-4" aria-hidden /> To try
                  </p>
                  <ul className="grid list-disc gap-1 pl-5">
                    {data.summary.actions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {data.summary.aiDrafted ? <p className="text-xs text-muted-foreground">Written with AI from what was said, and checked by your coach.</p> : null}
            </CardContent>
          </Card>
        ) : null}
        {children}
      </div>

      <Tabs defaultValue={data.chapters.length ? "chapters" : "transcript"} className="min-w-0">
        <TabsList className="w-full">
          {data.chapters.length ? <TabsTrigger value="chapters">Chapters</TabsTrigger> : null}
          <TabsTrigger value="transcript">Transcript</TabsTrigger>
          <TabsTrigger value="comments">Comments{data.comments.length ? ` (${data.comments.length})` : ""}</TabsTrigger>
        </TabsList>
        {data.chapters.length ? (
          <TabsContent value="chapters">
            <ol className="grid gap-0.5">
              {data.chapters.map((c, i) => (
                <li key={c.id}>
                  <button type="button" aria-current={i === activeChapter ? "true" : undefined} onClick={() => seek(c.startS)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", i === activeChapter && "bg-primary/10 font-medium")}>
                    <span className="w-10 shrink-0 tabular-nums text-muted-foreground">{clockTime(c.startS)}</span>
                    <span className="min-w-0 flex-1">{c.title}</span>
                    {c.dataKind ? <BarChart3Icon className="size-4 shrink-0 text-muted-foreground" aria-label="About your numbers" /> : null}
                  </button>
                </li>
              ))}
            </ol>
          </TabsContent>
        ) : null}
        <TabsContent value="transcript">
          {ready ? (
            <TranscriptPanel videoId={videoId} vtt={transcript.vtt} time={time} onSeek={seek} canEdit={side === "coach"} canDownload />
          ) : (
            <p className="text-sm text-muted-foreground">
              {transcript?.status === "failed" || transcript?.status === "unavailable" ? "There's no transcript for this one." : "The transcript is still being written. It appears here when it's ready."}
            </p>
          )}
        </TabsContent>
        <TabsContent value="comments">
          <CommentsPanel videoId={videoId} comments={data.comments} time={now} onSeek={seek} canComment={canComment} />
        </TabsContent>
      </Tabs>
    </div>
    </div>
  );
}
