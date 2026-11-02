import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBack } from "@/components/honest/page-back";
import { ShareRecap } from "@/components/recaps/share-recap";
import { requireClient } from "@/lib/auth/session";
import { logoPublicUrl } from "@/lib/brand/logo";
import { getProgress } from "@/lib/data/progress";
import { getRecap } from "@/lib/data/recaps-read";
import { pickPhotoPair } from "@/lib/recaps/lines";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "My recap" };

export default async function RecapPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();
  const ctx = await requireClient();
  const db = await createClient();
  // Row-level security only ever returns a released recap of this client's own.
  const recap = await getRecap(db, id);
  if (!recap || recap.status !== "released" || !recap.stats) notFound();
  const progress = recap.stats.hasPhotos ? await getProgress(db, ctx.client.id) : null;
  const pair = progress ? pickPhotoPair(progress.photos.map((p) => ({ takenOn: p.takenOn, pose: p.pose, url: p.url }))) : null;

  return (
    <div className="grid gap-5">
      <PageBack href="/client/recaps" label="My recaps" />
      <h1 className="text-2xl font-semibold tracking-tight">Your {recap.dayNumber}-day recap</h1>
      <ShareRecap
        recapId={recap.id}
        stats={recap.stats}
        caption={recap.caption}
        brand={{ name: ctx.coachName, colour: ctx.coach.brand_colour, logoUrl: logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL, ctx.coach.logo_path) }}
        firstName={ctx.client.full_name.split(/\s+/)[0]}
        photoPair={pair}
        coachName={ctx.coachName}
      />
      {recap.captionAi ? <p className="text-xs text-muted-foreground">The caption was drafted with AI help and checked by {ctx.coachName.split(/\s+/)[0]}. The numbers are worked out by the app from your own data.</p> : null}
    </div>
  );
}
