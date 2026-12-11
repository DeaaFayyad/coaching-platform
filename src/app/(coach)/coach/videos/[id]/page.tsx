import { ArrowLeftIcon, CheckCircle2Icon, CircleDashedIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Watch } from "@/components/video/player/watch";
import { SummaryPanel } from "@/components/video/summary-panel";
import { KeepVideo, VideoControls } from "@/components/video/video-detail";
import { requireCoach } from "@/lib/auth/session";
import { loadSummaryDraft } from "@/lib/data/video-summary";
import { loadWatch, type WatchData } from "@/lib/data/video-watch";
import { aiAvailability } from "@/lib/ai/runtime";
import { formatDateTime, formatDMY, todayIn } from "@/lib/format/au";
import { nudgeHref } from "@/lib/messaging/nudges";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";
import { videoStatusLabel } from "@/lib/video/labels";
import { canNudge } from "@/lib/video/progress";
import { removalDate } from "@/lib/video/retention";

export const metadata: Metadata = { title: "Video" };
export const maxDuration = 120;

/** Whether the client has watched it, with an optional hello after two days. The coach always writes and sends it. */
function Seen({ video, firstName, timeZone }: { video: WatchData; firstName: string; timeZone: string }) {
  const seen = video.seenByOther;
  const share = seen && video.durationS ? Math.min(100, Math.round((seen.watchedS / video.durationS) * 100)) : 0;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {seen ? (
        <p className="flex items-center gap-1.5">
          <CheckCircle2Icon className="size-4" aria-hidden />
          {seen.completed ? `${firstName} watched it` : `${firstName} watched ${share}% of it`}
          <span className="text-muted-foreground">· {formatDateTime(seen.lastAt, timeZone)}</span>
        </p>
      ) : (
        <p className="flex items-center gap-1.5">
          <CircleDashedIcon className="size-4" aria-hidden /> Not yet watched
        </p>
      )}
      {canNudge(video.publishedAt, Boolean(seen), new Date()) ? (
        <Button asChild variant="link" size="sm" className="h-auto p-0">
          <Link href={nudgeHref(video.clientId, "video")}>Draft a gentle nudge</Link>
        </Button>
      ) : null}
    </div>
  );
}

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const supabase = await createClient();
  // Row-level security: only this coach's own videos, and never a client's unsent reply.
  const { data: row } = await supabase.from("video_messages").select("client_id, retention_until, retention_notice_at, clients(full_name)").eq("id", id).maybeSingle();
  if (!row) notFound();
  const clientName = row.clients?.full_name ?? "Client";
  const firstName = clientName.split(/\s+/)[0];
  const video = await loadWatch(supabase, id, { id: ctx.user.id, names: { coach: "Coach", client: firstName } });
  if (!video) notFound();
  const fromClient = video.kind === "client_reply";
  const title = video.title || (fromClient ? `${firstName}'s ${video.media === "audio" ? "voice note" : "reply"}` : "Review");
  const playable = video.status === "ready" || video.status === "published";
  // Drafted notes are for reviews, once there are words to draft them from.
  const notes = playable && !fromClient && video.transcript?.status === "ready" ? await Promise.all([loadSummaryDraft(supabase, video.id), aiAvailability(supabase, ctx.coach.id, video.clientId)]) : null;
  const controls = <VideoControls key={video.status} videoId={video.id} status={video.status} title={video.title} note={video.note} mine={video.createdBy === ctx.user.id} clientName={clientName} backHref={`/coach/clients/${video.clientId}`} />;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4">
      <div>
        <Link href={`/coach/clients/${video.clientId}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> {clientName}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <Badge variant={video.status === "published" ? "secondary" : "outline"}>{videoStatusLabel(video.status)}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{formatDateTime(video.createdAt, ctx.profile.timezone)}</p>
      </div>
      {video.status === "published" && video.createdBy === ctx.user.id ? <Seen video={video} firstName={firstName} timeZone={ctx.profile.timezone} /> : null}
      {playable ? (
        <KeepVideo videoId={video.id} untilText={formatDMY(todayIn(ctx.profile.timezone, removalDate({ retentionUntil: row.retention_until, noticeAt: row.retention_notice_at })))} warn={row.retention_notice_at !== null} />
      ) : null}
      {playable ? (
        <Watch data={video} label={title} side="coach" canComment>
          {controls}
          {notes ? <SummaryPanel videoId={video.id} clientId={video.clientId} firstName={firstName} videoTitle={video.title} unavailable={notes[1].ok ? null : notes[1].message} draft={notes[0].draft} chapters={notes[0].chapters} /> : null}
        </Watch>
      ) : (
        <div className="max-w-3xl">{controls}</div>
      )}
    </div>
  );
}
