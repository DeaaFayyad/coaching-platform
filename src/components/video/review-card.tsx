import { PlayIcon, VideoIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { grantPlayback } from "@/lib/video/playback";
import { storedAsset } from "@/lib/video/store";
import { clockTime } from "@/lib/video/vtt";
import { cn } from "@/lib/utils";

/** Today's card for a review the client hasn't finished: one picture, one button. */
export async function NewReviewCard({ review, coachName }: { review: { id: string; title: string; durationS: number }; coachName: string }) {
  const poster = (await grantPlayback(await createClient(), review.id, storedAsset).catch(() => null))?.posterUrl ?? null;
  const first = coachName.split(/\s+/)[0];
  return (
    <Card className="border-primary/40 bg-primary/5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <VideoIcon className="size-5 text-primary" aria-hidden /> Your coach recorded a review
        </CardTitle>
        <CardDescription>
          {review.title || `From ${first}`}
          {review.durationS ? ` · ${clockTime(review.durationS)}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div aria-hidden className="relative grid aspect-video place-items-center overflow-hidden rounded-xl bg-black text-white">
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address; next/image would try to cache it
            <img src={poster} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}
          <PlayIcon className="relative size-10 drop-shadow" />
        </div>
        <Link href={`/client/reviews/${review.id}`} className={cn(buttonVariants(), "h-12 w-full text-base")}>
          Watch
        </Link>
      </CardContent>
    </Card>
  );
}
