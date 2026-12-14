import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { videoStatusLabel } from "@/lib/video/labels";

/** The latest videos to and from one client, for the coach. */
export async function ClientVideos({ clientId, timeZone }: { clientId: string; timeZone: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("video_messages").select("id, title, kind, media, status, created_at, clients(profile_id), video_views(viewer_id)").eq("client_id", clientId).neq("status", "deleted").order("created_at", { ascending: false }).limit(5);
  if (!data?.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Videos</CardTitle>
        <CardDescription>Reviews you&apos;ve recorded and their replies.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm">
          {data.map((v) => (
            <li key={v.id} className="flex min-w-0 items-center justify-between gap-2">
              <Link href={`/coach/videos/${v.id}`} className="min-w-0 truncate font-medium underline-offset-4 hover:underline">
                {v.title || (v.kind === "client_reply" ? (v.media === "audio" ? "Voice note" : "Video reply") : "Review")}
                <span className="block text-xs font-normal text-muted-foreground">
                  {formatDateTime(v.created_at, timeZone)}
                  {v.status === "published" && v.kind !== "client_reply" ? (v.video_views.some((view) => view.viewer_id === v.clients?.profile_id) ? " · Watched" : " · Not yet watched") : ""}
                </span>
              </Link>
              <Badge variant={v.status === "published" ? "secondary" : "outline"}>{videoStatusLabel(v.status)}</Badge>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
