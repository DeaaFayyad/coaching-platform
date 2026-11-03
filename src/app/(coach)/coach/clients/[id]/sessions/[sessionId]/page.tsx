import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { MediaGallery } from "@/components/client/workout/media-ui";
import { RequestButton } from "@/components/coach/requests/request-sheet";
import { SessionSummary } from "@/components/training/session-summary";
import { requireCoach } from "@/lib/auth/session";
import { listSessionMedia } from "@/lib/data/session-media";
import { getSessionDetail } from "@/lib/data/training";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Workout" };

export default async function CoachSessionPage({ params }: { params: Promise<{ id: string; sessionId: string }> }) {
  const ctx = await requireCoach();
  const { id, sessionId } = await params;
  if (!uuidField.safeParse(id).success || !uuidField.safeParse(sessionId).success) notFound();

  const supabase = await createClient();
  // RLS lets a coach read only their own clients' sessions; the client id in the URL must also match.
  const detail = await getSessionDetail(supabase, sessionId);
  if (!detail || detail.session.client_id !== id) notFound();
  const [{ data: client }, media] = await Promise.all([supabase.from("clients").select("full_name").eq("id", id).maybeSingle(), listSessionMedia(supabase, sessionId, ctx.profile.id)]);
  const names = Object.fromEntries(detail.exercises.map((e) => [e.exerciseId, e.name]));

  return (
    <div className="max-w-2xl">
      <Link href={`/coach/clients/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> {client?.full_name ?? "Client"}
      </Link>
      <SessionSummary detail={detail} actions={<RequestButton clientId={id} sessionId={sessionId} label="Request something from this workout" />} media={<MediaGallery media={media} names={names} role="coach" timeZone={ctx.profile.timezone} />} />
    </div>
  );
}
