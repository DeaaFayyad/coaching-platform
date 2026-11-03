import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { WorkoutLoggerLoader } from "@/components/client/workout-logger-loader";
import { SessionSummary } from "@/components/training/session-summary";
import { requireClient } from "@/lib/auth/session";
import { getLoggerData, getSessionDetail } from "@/lib/data/training";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Workout" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireClient();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();

  const supabase = await createClient();
  const detail = await getSessionDetail(supabase, id);
  if (!detail || detail.session.client_id !== ctx.client.id) notFound();

  const back = (
    <Link href="/client/train" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
      <ArrowLeftIcon className="size-4" aria-hidden /> Train
    </Link>
  );

  if (detail.session.completed_at) {
    return (
      <>
        {back}
        <SessionSummary detail={detail} />
      </>
    );
  }

  const data = await getLoggerData(supabase, id, ctx.client.id, ctx.coachName);
  if (!data) notFound();
  return (
    <>
      {back}
      <WorkoutLoggerLoader data={data} />
    </>
  );
}
