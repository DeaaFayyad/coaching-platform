import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReviewStudio } from "@/components/video/review-studio";
import { requireCoach } from "@/lib/auth/session";
import { VIDEO_LIMITS } from "@/lib/config";
import { loadStudio } from "@/lib/data/video-studio";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";
import { getVideoProvider } from "@/lib/video/provider";

export const metadata: Metadata = { title: "Record a video" };
export const maxDuration = 120;

export default async function ReviewStudioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ checkin?: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  const query = await searchParams;
  if (!uuidField.safeParse(id).success) notFound();
  const checkinId = query.checkin && uuidField.safeParse(query.checkin).success ? query.checkin : null;

  const supabase = await createClient();
  // Row-level security: another coach's client is simply "not found".
  const { data: client } = await supabase.from("clients").select("id, full_name, profile_id").eq("id", id).maybeSingle();
  if (!client) notFound();
  const provider = getVideoProvider();
  const [data, settings] = await Promise.all([
    loadStudio(supabase, { coachId: ctx.coach.id, clientId: id, checkinId, today: todayIn(ctx.profile.timezone), timeZone: ctx.profile.timezone }),
    supabase.from("coach_settings").select("video_consent_at").eq("coach_id", ctx.coach.id).maybeSingle(),
  ]);
  const firstName = client.full_name.split(/\s+/)[0];

  return (
    <div className="grid gap-4">
      <div>
        <Link href={`/coach/clients/${id}`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> {client.full_name}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Record a video for {firstName}</h1>
        {client.profile_id === null ? <p className="text-sm text-muted-foreground">{firstName} hasn&apos;t joined yet. They&apos;ll be able to watch it once they do.</p> : null}
      </div>
      {provider ? (
        <ReviewStudio
          // A different client is a different studio: nothing carries over.
          key={id}
          target={{
            userId: ctx.user.id,
            side: "coach",
            clientId: client.id,
            clientName: client.full_name,
            checkinId: data.checkIn && checkinId === data.checkIn.id ? checkinId : null,
            parentId: null,
            requestId: null,
            returnHref: `/coach/clients/${id}/review${checkinId ? `?checkin=${checkinId}` : ""}`,
            maxSeconds: VIDEO_LIMITS.maxCoachSeconds,
          }}
          data={data}
          consented={Boolean(settings.data?.video_consent_at)}
          canTrim={provider.canClip}
          timeZone={ctx.profile.timezone}
        />
      ) : (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">Video isn&apos;t set up here yet. It needs a video provider: see the README.</p>
      )}
    </div>
  );
}
