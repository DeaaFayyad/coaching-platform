import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { SessionSummary } from "@/components/training/session-summary";
import { requireCoach } from "@/lib/auth/session";
import { getSessionDetail } from "@/lib/data/training";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Workout" };

export default async function CoachSessionPage({ params }: { params: Promise<{ id: string; sessionId: string }> }) {
  await requireCoach();
  const { id, sessionId } = await params;
  if (!uuidField.safeParse(id).success || !uuidField.safeParse(sessionId).success) notFound();

  const supabase = await createClient();
  // RLS lets a coach read only their own clients' sessions; the client id in the URL must also match.
  const detail = await getSessionDetail(supabase, sessionId);
  if (!detail || detail.session.client_id !== id) notFound();
  const { data: client } = await supabase.from("clients").select("full_name").eq("id", id).maybeSingle();

  return (
    <div className="max-w-2xl">
      <Link href={`/coach/clients/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> {client?.full_name ?? "Client"}
      </Link>
      <SessionSummary detail={detail} />
    </div>
  );
}
