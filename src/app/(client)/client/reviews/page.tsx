import { PlayIcon, VideoIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageBack } from "@/components/honest/page-back";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { requireClient } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { grantPlayback } from "@/lib/video/playback";
import { storedAsset } from "@/lib/video/store";
import { clockTime } from "@/lib/video/vtt";

export const metadata: Metadata = { title: "Reviews" };

export default async function ReviewsPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const first = ctx.coachName.split(/\s+/)[0];
  const { data } = await supabase
    .from("video_messages")
    .select("id, title, duration_s, published_at, created_at, video_views(viewer_id)")
    .eq("client_id", ctx.client.id)
    .in("kind", ["coach_review", "live_call"])
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(30);
  // Thumbnails are signed like the video itself, and looked up as this client.
  const videos = await Promise.all(
    (data ?? []).map(async (v) => ({
      ...v,
      poster: (await grantPlayback(supabase, v.id, storedAsset).catch(() => null))?.posterUrl ?? null,
      watched: v.video_views.some((view) => view.viewer_id === ctx.user.id),
    })),
  );

  return (
    <div className="grid gap-5">
      <PageBack href="/client/progress" label="Progress" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
        <p className="text-sm text-muted-foreground">Videos {first} has recorded for you. Only the two of you can watch them.</p>
      </div>
      {videos.length === 0 ? (
        <EmptyState icon={VideoIcon} title="No reviews yet" description={`When ${first} records one for you, it appears here.`} />
      ) : (
        <ul className="grid gap-3">
          {videos.map((v) => (
            <li key={v.id}>
              <Link href={`/client/reviews/${v.id}`} className="flex gap-3 rounded-xl border p-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="relative grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-lg bg-black text-white">
                  {v.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address; next/image would try to cache it
                    <img src={v.poster} alt="" className="absolute inset-0 size-full object-cover" />
                  ) : null}
                  <PlayIcon className="relative size-6 drop-shadow" aria-hidden />
                </span>
                <span className="grid min-w-0 content-center gap-0.5">
                  <span className="truncate font-semibold">{v.title || `A review from ${first}`}</span>
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(v.published_at ?? v.created_at, ctx.profile.timezone)}
                    {v.duration_s ? ` · ${clockTime(Number(v.duration_s))}` : ""}
                  </span>
                  {v.watched ? null : (
                    <Badge variant="secondary" className="w-fit">
                      New
                    </Badge>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
