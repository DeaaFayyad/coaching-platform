import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { ClientPrivateForm, ClientProfileForm, InvitePanel } from "@/components/coach/client-forms";
import { ClientNutrition } from "@/components/coach/client-nutrition";
import { ClientTrainingCard } from "@/components/coach/client-training";
import { HabitList } from "@/components/habits/habit-list";
import { NewHabitForm } from "@/components/habits/habit-forms";
import { FoodDbBanner } from "@/components/nutrition/food-db-banner";
import { ProgressView } from "@/components/progress/progress-view";
import { ActionButton } from "@/components/shared/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateHabit } from "@/lib/actions/habits";
import { inviteState } from "@/lib/auth/invite-token";
import { requireCoach } from "@/lib/auth/session";
import { getHabits } from "@/lib/data/habits";
import { getActivePlan, getWeekView, loadTargetRows } from "@/lib/data/nutrition";
import { getProgress } from "@/lib/data/progress";
import { getClientTraining } from "@/lib/data/training";
import { formatDMY, isYmd, todayIn, weekStart } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Client" };

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "training", label: "Training" },
  { key: "nutrition", label: "Nutrition" },
  { key: "progress", label: "Progress" },
  { key: "habits", label: "Habits" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function ClientDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; week?: string }> }) {
  const ctx = await requireCoach();
  const { id } = await params;
  const query = await searchParams;
  if (!uuidField.safeParse(id).success) notFound();
  const tab: Tab = TABS.some((t) => t.key === query.tab) ? (query.tab as Tab) : "overview";

  const supabase = await createClient();
  // RLS means a coach can only ever load their own clients; anyone else's id is simply "not found".
  const { data: client } = await supabase.from("clients").select("*, client_private(*)").eq("id", id).maybeSingle();
  if (!client) notFound();

  const joined = client.profile_id !== null;
  const today = todayIn(ctx.profile.timezone);

  let invite: ReturnType<typeof inviteState> | null = null;
  if (!joined) {
    const { data: latest } = await supabase.from("invites").select("accepted_at, revoked_at, expires_at").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    invite = latest ? inviteState(latest) : null;
  }
  const priv = client.client_private;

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

      <nav aria-label="Client sections" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "overview" ? `/coach/clients/${id}` : `/coach/clients/${id}?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", tab === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Profile</CardTitle>
                <CardDescription>Your client can see these details.</CardDescription>
              </CardHeader>
              <CardContent>
                <ClientProfileForm id={client.id} fullName={client.full_name} goalText={client.goal_text} goalType={client.goal_type} startDate={client.start_date} status={client.status} heightCm={client.height_cm} />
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
        </>
      ) : null}

      {tab === "training" ? <TrainingTab clientId={id} clientName={client.full_name} today={today} /> : null}
      {tab === "nutrition" ? <NutritionTab clientId={id} clientName={client.full_name} today={today} weekParam={query.week} /> : null}
      {tab === "progress" ? <ProgressTab clientId={id} /> : null}
      {tab === "habits" ? <HabitsTab clientId={id} today={today} /> : null}
    </div>
  );
}

async function TrainingTab({ clientId, clientName, today }: { clientId: string; clientName: string; today: string }) {
  const supabase = await createClient();
  const [training, templates] = await Promise.all([getClientTraining(supabase, clientId, today), supabase.from("programs").select("id, name").eq("is_template", true).order("name").limit(500)]);
  if (templates.error) throw templates.error;
  return <ClientTrainingCard clientId={clientId} clientName={clientName} training={training} templates={templates.data} today={today} />;
}

async function NutritionTab({ clientId, clientName, today, weekParam }: { clientId: string; clientName: string; today: string; weekParam?: string }) {
  const supabase = await createClient();
  const start = weekStart(weekParam && isYmd(weekParam) ? weekParam : today);
  const [week, targetRows, plan, templates] = await Promise.all([
    getWeekView(supabase, clientId, start),
    loadTargetRows(supabase, clientId),
    getActivePlan(supabase, clientId),
    supabase.from("meal_plans").select("id, name").eq("is_template", true).order("name").limit(500),
  ]);
  if (templates.error) throw templates.error;
  return (
    <div className="grid gap-4">
      <FoodDbBanner role="coach" />
      <ClientNutrition clientId={clientId} clientName={clientName} today={today} week={week} targetRows={targetRows} plan={plan} templates={templates.data} />
    </div>
  );
}

async function ProgressTab({ clientId }: { clientId: string }) {
  const data = await getProgress(await createClient(), clientId);
  return <ProgressView data={data} canDeletePhotos={false} />;
}

async function HabitsTab({ clientId, today }: { clientId: string; today: string }) {
  const habits = await getHabits(await createClient(), clientId, today);
  const custom = habits.filter((h) => !h.builtIn);
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Habits</CardTitle>
          <CardDescription>Your client logs these each day. Water comes from their food diary.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <HabitList habits={habits} date={today} readOnly />
          {custom.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Manage habits">
              {custom.map((h) => (
                <li key={h.id}>
                  <ActionButton action={updateHabit} fields={{ id: h.id, name: h.name, target: h.target === null ? "" : String(h.target), active: String(!h.active) }} variant="outline" size="xs">
                    {h.active ? `Pause ${h.name}` : `Resume ${h.name}`}
                  </ActionButton>
                </li>
              ))}
            </ul>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Add a habit</CardTitle>
        </CardHeader>
        <CardContent>
          <NewHabitForm clientId={clientId} />
        </CardContent>
      </Card>
    </div>
  );
}
