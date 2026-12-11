import { LockIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBack } from "@/components/honest/page-back";
import { Watch } from "@/components/video/player/watch";
import { requireClient } from "@/lib/auth/session";
import { loadWatch } from "@/lib/data/video-watch";
import { formatDateTime } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireClient();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const first = ctx.coachName.split(/\s+/)[0];
  // Row-level security: published videos for this client, and this client's own replies.
  const video = await loadWatch(await createClient(), id, { id: ctx.user.id, names: { coach: first, client: ctx.client.full_name.split(/\s+/)[0] } });
  if (!video) notFound();
  const own = video.createdBy === ctx.user.id;
  const title = video.title || (own ? "Your reply" : `A review from ${first}`);

  return (
    <div className="grid gap-4">
      <PageBack href="/client/reviews" label="Reviews" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{formatDateTime(video.publishedAt ?? video.createdAt, ctx.profile.timezone)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <LockIcon className="size-3.5 shrink-0" aria-hidden /> Private: only you and {first} can watch this.
        </p>
      </div>
      {video.status === "ready" || video.status === "published" ? (
        <Watch data={video} label={title} side="client" canComment={video.status === "published"} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          This one is still getting ready. Check back in a few minutes.
        </p>
      )}
    </div>
  );
}
