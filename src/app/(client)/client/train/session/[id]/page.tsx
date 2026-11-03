import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, PencilIcon } from "lucide-react";
import { RepeatWorkoutButton } from "@/components/client/repeat-workout-button";
import { WorkoutLoggerLoader } from "@/components/client/workout-logger-loader";
import { MediaGallery } from "@/components/client/workout/media-ui";
import { SessionSummary } from "@/components/training/session-summary";
import { ReactionBar, SessionComments } from "@/components/training/session-feedback";
import { buttonVariants } from "@/components/ui/button";
import { requireClient } from "@/lib/auth/session";
import { getSessionFeedback } from "@/lib/data/feedback";
import { getReadiness } from "@/lib/data/readiness";
import { listClientRequests, shownInSession } from "@/lib/data/requests";
import { listSessionMedia } from "@/lib/data/session-media";
import { getLoggerData, getSessionDetail } from "@/lib/data/training";
import { createClient } from "@/lib/supabase/server";
import { needsAnswer } from "@/lib/requests/rules";
import { todayIn } from "@/lib/format/au";
import { cn } from "@/lib/utils";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Workout" };

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const ctx = await requireClient();
  const { id } = await params;
  const { edit } = await searchParams;
  if (!uuidField.safeParse(id).success) notFound();

  const supabase = await createClient();
  const detail = await getSessionDetail(supabase, id);
  if (!detail || detail.session.client_id !== ctx.client.id) notFound();

  const back = (
    <Link href="/client/train" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
      <ArrowLeftIcon className="size-4" aria-hidden /> Train
    </Link>
  );
  const media = await listSessionMedia(supabase, id, ctx.profile.id);

  // A finished workout can be opened again to fix a weight or add a note (`?edit=1`); saving it re-checks the records.
  if (detail.session.completed_at && edit !== "1") {
    const names = Object.fromEntries(detail.exercises.map((e) => [e.exerciseId, e.name]));
    const feedback = await getSessionFeedback(supabase, id, ctx.profile.id);
    return (
      <>
        {back}
        <SessionSummary
          detail={detail}
          actions={
            <>
              <RepeatWorkoutButton sessionId={id} />
              <Link href={`/client/train/session/${id}?edit=1`} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>
                <PencilIcon aria-hidden /> Edit
              </Link>
            </>
          }
          media={<MediaGallery media={media} names={names} role="client" timeZone={ctx.profile.timezone} />}
          prReactions={(recordId) => <ReactionBar sessionId={id} recordId={recordId} initial={feedback.reactions} label="Reactions to this personal best" />}
          feedback={
            <div className="grid gap-4">
              <ReactionBar sessionId={id} initial={feedback.reactions} label="Reactions to this workout" />
              <SessionComments sessionId={id} initial={feedback.comments} viewer="client" otherName={ctx.coachName.split(/\s+/)[0]} timeZone={ctx.profile.timezone} />
            </div>
          }
        />
      </>
    );
  }

  const data = await getLoggerData(supabase, id, ctx.client.id, ctx.coachName);
  if (!data) notFound();
  // What the coach has asked for and how often each has already come up in this workout (so a refresh cannot reset the cap).
  const [allRequests, shownCounts, readiness] = await Promise.all([listClientRequests(supabase, ctx.client.id), shownInSession(supabase, id), getReadiness(supabase, ctx.client.id, todayIn(ctx.profile.timezone))]);
  return (
    <>
      {back}
      <WorkoutLoggerLoader data={data} media={media} requests={allRequests.filter(needsAnswer)} shownCounts={shownCounts} timeZone={ctx.profile.timezone} readiness={readiness} />
    </>
  );
}
