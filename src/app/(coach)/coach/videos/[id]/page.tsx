import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { VideoControls } from "@/components/video/video-detail";
import { requireCoach } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";
import { videoStatusLabel } from "@/lib/video/labels";

export const metadata: Metadata = { title: "Video" };
export const maxDuration = 120;

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const supabase = await createClient();
  // Row-level security: only this coach's own videos, and never a client's unsent reply.
  const { data: video } = await supabase.from("video_messages").select("id, client_id, kind, media, title, note, status, created_by, created_at, published_at, clients(full_name)").eq("id", id).maybeSingle();
  if (!video || video.status === "deleted") notFound();
  const clientName = video.clients?.full_name ?? "Client";
  const fromClient = video.kind === "client_reply";

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <div>
        <Link href={`/coach/clients/${video.client_id}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> {clientName}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{video.title || (fromClient ? `${clientName.split(/\s+/)[0]}'s reply` : "Review")}</h1>
          <Badge variant={video.status === "published" ? "secondary" : "outline"}>{videoStatusLabel(video.status)}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{formatDateTime(video.created_at, ctx.profile.timezone)}</p>
      </div>
      <VideoControls key={video.status} videoId={video.id} status={video.status} title={video.title} note={video.note} mine={video.created_by === ctx.user.id} clientName={clientName} backHref={`/coach/clients/${video.client_id}`} />
    </div>
  );
}
