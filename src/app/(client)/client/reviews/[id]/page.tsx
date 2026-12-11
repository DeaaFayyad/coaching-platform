import { LockIcon, MicIcon, VideoIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBack } from "@/components/honest/page-back";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Watch } from "@/components/video/player/watch";
import { ReplyRecorder } from "@/components/video/reply-recorder";
import { DeleteVideo } from "@/components/video/video-detail";
import { requireClient } from "@/lib/auth/session";
import { VIDEO_LIMITS } from "@/lib/config";
import { loadWatch } from "@/lib/data/video-watch";
import { formatDateTime, formatDMY, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";
import { currentVideoMode } from "@/lib/video/provider";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireClient();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const first = ctx.coachName.split(/\s+/)[0];
  // Row-level security: published videos for this client, and this client's own replies.
  const supabase = await createClient();
  const video = await loadWatch(supabase, id, { id: ctx.user.id, names: { coach: first, client: ctx.client.full_name.split(/\s+/)[0] } });
  if (!video) notFound();
  const own = video.createdBy === ctx.user.id;
  const canReply = !own && video.status === "published" && currentVideoMode() !== "off";
  const replies = own ? [] : ((await supabase.from("video_messages").select("id, media, status, created_at").eq("parent_id", video.id).eq("created_by", ctx.user.id).neq("status", "deleted").order("created_at")).data ?? []);
  const title = video.title || (own ? "Your reply" : `A review from ${first}`);

  return (
    <div className="grid gap-4">
      <PageBack href="/client/reviews" label="Reviews" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{formatDateTime(video.publishedAt ?? video.createdAt, ctx.profile.timezone)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <LockIcon className="size-3.5 shrink-0" aria-hidden /> Private: only you and {first} can watch this. Kept until {formatDMY(todayIn(ctx.profile.timezone, new Date(video.removedAt)))}.
        </p>
      </div>
      {video.status === "ready" || video.status === "published" ? (
        <Watch data={video} label={title} side="client" canComment={video.status === "published"} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          This one is still getting ready. Check back in a few minutes.
        </p>
      )}

      {canReply ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reply to {first}</CardTitle>
            <CardDescription>Only you and {first} can watch it, and you can delete it any time.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {replies.length > 0 ? (
              <ul className="grid gap-2 text-sm">
                {replies.map((r) => (
                  <li key={r.id}>
                    <Link href={`/client/reviews/${r.id}`} className="flex min-h-11 items-center gap-2 rounded-lg border px-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                      {r.media === "audio" ? <MicIcon className="size-4" aria-hidden /> : <VideoIcon className="size-4" aria-hidden />}
                      Your {r.media === "audio" ? "voice note" : "video"}, {formatDateTime(r.created_at, ctx.profile.timezone)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <ReplyRecorder voice maxSeconds={VIDEO_LIMITS.maxReplySeconds} sendLabel={`Send to ${first}`} reply={{ userId: ctx.user.id, clientId: ctx.client.id, parentId: video.id, coachName: first }} />
          </CardContent>
        </Card>
      ) : null}

      {own ? <DeleteVideo videoId={video.id} backHref={video.checkinId ? "/client/check-in" : "/client/reviews"} /> : null}
    </div>
  );
}
