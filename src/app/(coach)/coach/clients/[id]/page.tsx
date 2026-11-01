import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { ClientPrivateForm, ClientProfileForm, InvitePanel } from "@/components/coach/client-forms";
import { ClientTrainingCard } from "@/components/coach/client-training";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { inviteState } from "@/lib/auth/invite-token";
import { requireCoach } from "@/lib/auth/session";
import { getClientTraining } from "@/lib/data/training";
import { formatDMY, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Client" };

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  if (!uuidField.safeParse(id).success) notFound();

  const supabase = await createClient();
  // RLS means a coach can only ever load their own clients; anyone else's id is simply "not found".
  const { data: client } = await supabase.from("clients").select("*, client_private(*)").eq("id", id).maybeSingle();
  if (!client) notFound();

  const joined = client.profile_id !== null;
  let invite: ReturnType<typeof inviteState> | null = null;
  if (!joined) {
    const { data: latest } = await supabase
      .from("invites")
      .select("accepted_at, revoked_at, expires_at")
      .eq("client_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    invite = latest ? inviteState(latest) : null;
  }
  const priv = client.client_private;

  const today = todayIn(ctx.profile.timezone);
  const [training, templatesRes] = await Promise.all([
    getClientTraining(supabase, id, today),
    supabase.from("programs").select("id, name").eq("is_template", true).order("name").limit(500),
  ]);
  if (templatesRes.error) throw templatesRes.error;

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/coach/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> Clients
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{client.full_name}</h1>
          <StatusBadge status={client.status} />
          <InviteBadge state={invite} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {client.email} · started {formatDMY(client.start_date)}
          {joined ? "" : " · hasn't joined yet"}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Your client can see these details.</CardDescription>
          </CardHeader>
          <CardContent>
            <ClientProfileForm
              id={client.id}
              fullName={client.full_name}
              goalText={client.goal_text}
              goalType={client.goal_type}
              startDate={client.start_date}
              status={client.status}
              heightCm={client.height_cm}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Private notes</CardTitle>
            <CardDescription>Visible only to you.</CardDescription>
          </CardHeader>
          <CardContent>
            <ClientPrivateForm clientId={client.id} notes={priv?.notes ?? ""} tags={priv?.tags ?? []} renewalDate={priv?.renewal_date ?? null} />
          </CardContent>
        </Card>
      </div>

      {!joined ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitation</CardTitle>
          </CardHeader>
          <CardContent>
            <InvitePanel clientId={client.id} state={invite === "pending" || invite === "expired" || invite === "revoked" ? invite : null} />
          </CardContent>
        </Card>
      ) : null}

      <ClientTrainingCard clientId={client.id} clientName={client.full_name} training={training} templates={templatesRes.data} today={today} />
    </div>
  );
}
