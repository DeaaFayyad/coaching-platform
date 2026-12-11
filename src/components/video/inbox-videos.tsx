import { CheckCircle2Icon, CircleDashedIcon, MicIcon, VideoIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { videoStatusLabel } from "@/lib/video/labels";

const snippet = (text: string | undefined) => (text ? (text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text) : null);
const row = "grid gap-1 rounded-xl border p-3 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

/** Video and voice replies from clients that the coach hasn't opened yet, with the start of what was said. */
export async function VideoReplies({ coachId, timeZone, clientId }: { coachId: string; timeZone: string; clientId?: string }) {
  const supabase = await createClient();
  let query = supabase.from("video_messages").select("id, media, created_at, clients(full_name), video_transcripts(text), video_views(viewer_id)").eq("coach_id", coachId).eq("kind", "client_reply").eq("status", "published").order("published_at", { ascending: false }).limit(20);
  if (clientId) query = query.eq("client_id", clientId);
  const { data } = await query;
  const unseen = (data ?? []).filter((v) => !v.video_views.some((view) => view.viewer_id === coachId)).slice(0, 5);
  if (unseen.length === 0) return null;
  return (
    <section aria-label="Video replies" className="grid gap-1.5">
      <h2 className="text-sm font-semibold">Video replies</h2>
      <ul className="grid gap-1.5">
        {unseen.map((v) => (
          <li key={v.id}>
            <Link href={`/coach/videos/${v.id}`} className={row}>
              <span className="flex items-center gap-2 font-medium">
                {v.media === "audio" ? <MicIcon className="size-4" aria-hidden /> : <VideoIcon className="size-4" aria-hidden />}
                {v.clients?.full_name ?? "Client"}
                <Badge variant="secondary" className="ml-auto">
                  New
                </Badge>
              </span>
              <span className="text-xs text-muted-foreground">{formatDateTime(v.created_at, timeZone)}</span>
              {snippet(v.video_transcripts?.text) ? <span className="text-muted-foreground">&ldquo;{snippet(v.video_transcripts?.text)}&rdquo;</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The review recorded against one check-in, whether it has been watched, and any replies to it. */
export async function CheckInVideos({ checkInId, coachId, timeZone }: { checkInId: string; coachId: string; timeZone: string }) {
  const supabase = await createClient();
  const { data: reviews } = await supabase.from("video_messages").select("id, title, status, created_at, clients(profile_id), video_views(viewer_id, completed)").eq("checkin_id", checkInId).eq("coach_id", coachId).eq("kind", "coach_review").neq("status", "deleted").order("created_at").limit(5);
  if (!reviews?.length) return null;
  const { data: replies } = await supabase.from("video_messages").select("id, media, created_at, video_transcripts(text)").in("parent_id", reviews.map((r) => r.id)).eq("kind", "client_reply").eq("status", "published").order("created_at").limit(10);
  return (
    <section aria-label="Videos on this check-in" className="grid gap-1.5">
      {reviews.map((v) => {
        const view = v.video_views.find((x) => x.viewer_id === v.clients?.profile_id);
        return (
          <Link key={v.id} href={`/coach/videos/${v.id}`} className={row}>
            <span className="flex flex-wrap items-center gap-2 font-medium">
              <VideoIcon className="size-4" aria-hidden /> {v.title || "Your review"}
              <Badge variant={v.status === "published" ? "secondary" : "outline"}>{videoStatusLabel(v.status)}</Badge>
              {v.status === "published" ? (
                <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  {view ? <CheckCircle2Icon className="size-3.5" aria-hidden /> : <CircleDashedIcon className="size-3.5" aria-hidden />}
                  {view ? "Watched" : "Not yet watched"}
                </span>
              ) : null}
            </span>
          </Link>
        );
      })}
      {(replies ?? []).map((v) => (
        <Link key={v.id} href={`/coach/videos/${v.id}`} className={`${row} ml-4`}>
          <span className="flex items-center gap-2 font-medium">
            {v.media === "audio" ? <MicIcon className="size-4" aria-hidden /> : <VideoIcon className="size-4" aria-hidden />}
            {v.media === "audio" ? "Voice note" : "Video"} reply
            <span className="ml-auto text-xs font-normal text-muted-foreground">{formatDateTime(v.created_at, timeZone)}</span>
          </span>
          {snippet(v.video_transcripts?.text) ? <span className="text-muted-foreground">&ldquo;{snippet(v.video_transcripts?.text)}&rdquo;</span> : null}
        </Link>
      ))}
    </section>
  );
}
