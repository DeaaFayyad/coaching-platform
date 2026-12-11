import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, MessageSquareIcon, VideoIcon } from "lucide-react";
import { InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { CheckInScheduleForm } from "@/components/coach/checkin-schedule-form";
import { ClientPrivateForm, ClientProfileForm, InvitePanel, type LastInvite } from "@/components/coach/client-forms";
import { deliveryMessage } from "@/lib/invites/delivery";
import { ClientSummary } from "@/components/coach/client-summary";
import { getClientOverview } from "@/lib/data/overview";
import { getHub } from "@/lib/data/hub";
import { Hub } from "@/components/hub/hub";
import { ClientNotes } from "@/components/coach/client-notes";
import { ClientVideos } from "@/components/video/client-videos";
import { ClientWeekStory } from "@/components/coach/client-week-story";
import { aiAvailability } from "@/lib/ai/runtime";
import { loadWeek } from "@/lib/data/week";
import { ClientRecaps } from "@/components/coach/client-recaps";
import { listRecapsForCoach, shareCounts } from "@/lib/data/recaps-read";
import { listSharedNotes, quickLogActivity } from "@/lib/data/honest";
import { parseRange } from "@/lib/stats/range";
import { ReviewBadge } from "@/components/coach/review-badge";
import { ClientNutrition } from "@/components/coach/client-nutrition";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { ProgressionPanel } from "@/components/coach/progression-panel";
import { getProgressionSuggestions } from "@/lib/data/progression";
import { RequestRows } from "@/components/coach/requests/request-rows";
import { RequestButton } from "@/components/coach/requests/request-sheet";
import { SuggestionsPanel } from "@/components/coach/requests/suggestions-panel";
import { listCoachRequests, suggestionFacts } from "@/lib/data/requests";
import { suggestRequests } from "@/lib/requests/suggest";
import { ClientTrainingCard } from "@/components/coach/client-training";
import { HabitList } from "@/components/habits/habit-list";
import { NewHabitForm } from "@/components/habits/habit-forms";
import { FoodDbBanner } from "@/components/nutrition/food-db-banner";
import { ProgressView } from "@/components/progress/progress-view";
import { ActionButton } from "@/components/shared/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { sendCheckInNow } from "@/lib/actions/checkins";
import { updateHabit } from "@/lib/actions/habits";
import { inviteState } from "@/lib/auth/invite-token";
import { requireCoach } from "@/lib/auth/session";
import { getSchedule, listClientCheckIns, listForms } from "@/lib/data/checkins";
import { getHabits } from "@/lib/data/habits";
import { getActivePlan, getWeekView, loadTargetRows } from "@/lib/data/nutrition";
import { getProgress } from "@/lib/data/progress";
import { getClientTraining } from "@/lib/data/training";
import { addDays, formatDMY, isYmd, todayIn, weekStart } from "@/lib/format/au";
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
  { key: "checkins", label: "Check-ins" },
  { key: "requests", label: "Requests" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function ClientDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; week?: string; range?: string; flag?: string }> }) {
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

  const overviewTab = tab === "overview" && joined;
  const flagId = tab === "overview" && query.flag && uuidField.safeParse(query.flag).success ? query.flag : null;
  // Every database call is a full round trip, and none of these needs another's answer, so they all go out together.
  const [latest, overview, hub, notes, weekStory, flag, railRequests, recapsAndShares] = await Promise.all([
    joined ? null : supabase.from("invites").select("accepted_at, revoked_at, expires_at, created_at, delivery, delivery_detail, email").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    overviewTab ? getClientOverview(supabase, id, today, ctx.profile.timezone) : null,
    overviewTab ? getHub(supabase, { clientId: id, viewer: "coach", firstName: client.full_name.split(/\s+/)[0], coachName: ctx.coach.business_name || ctx.profile.full_name, startDate: client.start_date, today, range: parseRange(query.range) }) : null,
    // What the client has shared and the seal has let through. RLS decides; nothing sealed or private comes back.
    overviewTab
      ? Promise.all([
          listSharedNotes(supabase, id, `${addDays(today, -21)}T00:00:00Z`),
          quickLogActivity(supabase, [id], addDays(today, -6)),
          supabase.from("coach_settings").select("journal_release").eq("coach_id", ctx.coach.id).maybeSingle(),
        ])
      : null,
    // The week as this coach can read it, for the "week" card. Rules only: no AI is called while the page loads. The AI buttons
    // need a submitted check-in to hang the answer on, so the card appears once there is one.
    overviewTab
      ? Promise.all([
          loadWeek(supabase, id, today),
          aiAvailability(supabase, ctx.coach.id, id),
          supabase.from("check_ins").select("id").eq("client_id", id).eq("state", "submitted").order("due_on", { ascending: false }).limit(1).maybeSingle(),
        ])
      : null,
    // Arrived from a flag on the dashboard: which note to mark, and the words that matched.
    flagId ? supabase.from("attention_flags").select("source_id, matched, via").eq("id", flagId).eq("client_id", id).maybeSingle() : null,
    joined ? listCoachRequests(supabase, { clientId: id, limit: 6 }) : [],
    overviewTab
      ? listRecapsForCoach(supabase, id).then(async (recaps) => ({ recaps, shares: await shareCounts(supabase, recaps.filter((r) => r.status === "released").map((r) => r.id)) }))
      : { recaps: [], shares: new Map<string, number>() },
  ]);
  const invite: ReturnType<typeof inviteState> | null = latest?.data ? inviteState(latest.data) : null;
  const lastInvite: LastInvite | null = latest?.data
    ? { createdAt: latest.data.created_at, delivery: latest.data.delivery as LastInvite["delivery"], message: deliveryMessage(latest.data.delivery as LastInvite["delivery"], latest.data.delivery_detail, latest.data.email) }
    : null;
  const priv = client.client_private;
  const noteHighlight: { id: string; phrase: string | null } | undefined = flag?.data ? { id: flag.data.source_id, phrase: flag.data.via === "text" ? flag.data.matched : null } : undefined;
  const { recaps, shares } = recapsAndShares;

  return (
    <div className="grid gap-6">
      {/* The name and the tabs stay in view while the page scrolls. */}
      <div className="sticky top-0 z-20 -mx-4 -mt-4 grid gap-3 bg-background/95 px-4 pt-4 backdrop-blur sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
      <div>
        <Link href="/coach/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden /> Clients
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{client.full_name}</h1>
          <StatusBadge status={client.status} />
          <InviteBadge state={invite} />
          {joined ? (
            <span className="ml-auto flex items-center gap-2">
              <RequestButton clientId={client.id} />
              <Button asChild variant="outline" size="sm">
                <Link href={`/coach/clients/${client.id}/review`}>
                  <VideoIcon aria-hidden /> Record video
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={`/coach/messages?client=${client.id}`}>
                  <MessageSquareIcon aria-hidden /> Message
                </Link>
              </Button>
            </span>
          ) : null}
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
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
      <div className="grid min-w-0 gap-6">
      {tab === "overview" ? (
        <>
          {overview ? (
            <div data-coach-only>
              <ClientSummary o={overview} today={today} firstName={client.full_name.split(/\s+/)[0]} />
            </div>
          ) : null}
          {hub ? <Hub d={hub} basePath={`/coach/clients/${id}`} /> : null}
          <ClientRecaps firstName={client.full_name.split(/\s+/)[0]} recaps={recaps} shares={shares} />
          {notes ? <ClientNotes firstName={client.full_name.split(/\s+/)[0]} journal={notes[0].journal} quickLogs={notes[0].quickLogs} activity={notes[1].get(id)} release={notes[2].data?.journal_release === "immediately" ? "immediately" : "at_check_in"} today={today} highlight={noteHighlight} /> : null}
            <Card>
              <CardHeader>
                <CardTitle>Profile</CardTitle>
                <CardDescription>Your client can see these details.</CardDescription>
              </CardHeader>
              <CardContent>
                <ClientProfileForm id={client.id} fullName={client.full_name} goalText={client.goal_text} goalType={client.goal_type} startDate={client.start_date} status={client.status} heightCm={client.height_cm} />
              </CardContent>
            </Card>
          {!joined ? (
            <Card>
              <CardHeader>
                <CardTitle>Invitation</CardTitle>
              </CardHeader>
              <CardContent>
                <InvitePanel clientId={client.id} state={invite === "pending" || invite === "expired" || invite === "revoked" ? invite : null} last={lastInvite} />
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}

      {tab === "training" ? <TrainingTab clientId={id} clientName={client.full_name} today={today} /> : null}
      {tab === "nutrition" ? <NutritionTab clientId={id} clientName={client.full_name} today={today} weekParam={query.week} /> : null}
      {tab === "progress" ? <ProgressTab clientId={id} clientName={client.full_name} /> : null}
      {tab === "habits" ? <HabitsTab clientId={id} today={today} /> : null}
      {tab === "checkins" ? <CheckInsTab clientId={id} today={today} joined={joined} /> : null}
      {tab === "requests" ? <RequestsTab clientId={id} startDate={client.start_date} today={today} joined={joined} /> : null}
      </div>

      {joined ? (
        <aside aria-label="Brief, requests and notes" className="grid content-start gap-4 lg:sticky lg:top-28">
          {tab === "overview" && weekStory?.[2].data ? (
            <div data-coach-only>
              <ClientWeekStory
                checkInId={weekStory[2].data.id}
                firstName={client.full_name.split(/\s+/)[0]}
                week={{ patterns: weekStory[0].patterns.map((p) => p.summary), worth: weekStory[0].mismatches.map((m) => m.note), daysLogged: weekStory[0].logs.length, ai: { available: weekStory[1].ok, message: weekStory[1].ok ? undefined : weekStory[1].message } }}
              />
            </div>
          ) : null}
          {tab !== "requests" ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Requests</CardTitle>
                <RequestButton clientId={client.id} label="New" />
              </div>
              <CardDescription>What you&apos;ve asked this client for.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <RequestRows items={railRequests.slice(0, 4)} showClient={false} empty="Nothing asked for yet." />
              <Link href={`/coach/clients/${id}?tab=requests`} className="w-fit text-sm font-medium underline-offset-4 hover:underline">
                Everything sent to {client.full_name.split(/\s+/)[0]}
              </Link>
            </CardContent>
          </Card>
          ) : null}
          <ClientVideos clientId={client.id} timeZone={ctx.profile.timezone} />
          <Card data-coach-only>
            <CardHeader>
              <CardTitle>Private notes</CardTitle>
              <CardDescription>Visible only to you.</CardDescription>
            </CardHeader>
            <CardContent>
              <ClientPrivateForm clientId={client.id} notes={priv?.notes ?? ""} tags={priv?.tags ?? []} renewalDate={priv?.renewal_date ?? null} aiExcluded={priv?.ai_excluded ?? false} />
            </CardContent>
          </Card>
        </aside>
      ) : null}
      </div>
    </div>
  );
}

async function TrainingTab({ clientId, clientName, today }: { clientId: string; clientName: string; today: string }) {
  const supabase = await createClient();
  const [training, templates] = await Promise.all([getClientTraining(supabase, clientId, today), supabase.from("programs").select("id, name").eq("is_template", true).order("name").limit(500)]);
  if (templates.error) throw templates.error;
  const progression = await getProgressionSuggestions(supabase, clientId, today, training);
  return (
    <div className="grid gap-5">
      <div data-coach-only>
        <ProgressionPanel clientId={clientId} firstName={clientName.split(/\s+/)[0]} suggestions={progression.suggestions} />
      </div>
      <ClientTrainingCard clientId={clientId} clientName={clientName} training={training} templates={templates.data} today={today} />
    </div>
  );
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

async function ProgressTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const data = await getProgress(await createClient(), clientId);
  return <ProgressView data={data} canDeletePhotos={false} viewer={{ role: "coach", clientId, clientName }} />;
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

async function CheckInsTab({ clientId, today, joined }: { clientId: string; today: string; joined: boolean }) {
  const supabase = await createClient();
  const [schedule, forms, history] = await Promise.all([getSchedule(supabase, clientId), listForms(supabase), listClientCheckIns(supabase, clientId, 20)]);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Weekly check-in</CardTitle>
          <CardDescription>{joined ? "Created automatically each morning on the day you choose, with a reminder the next day." : "Check-ins start once this client has joined."}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <CheckInScheduleForm clientId={clientId} weekday={schedule?.weekday ?? 0} formId={schedule?.form_id ?? null} active={schedule?.active ?? true} forms={forms} />
          <div className="border-t pt-4">
            <ActionButton action={sendCheckInNow} fields={{ client_id: clientId, ...(schedule?.form_id ? { form_id: schedule.form_id } : {}) }} variant="outline" size="sm">
              Send a check-in now
            </ActionButton>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>History</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No check-ins yet.</p>
          ) : (
            <ul className="divide-y">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  {h.state === "pending" ? (
                    <span>{formatDMY(h.dueOn)}</span>
                  ) : (
                    <Link href={`/coach/inbox?filter=all&client=${clientId}&open=${h.id}`} className="font-medium underline-offset-4 hover:underline">
                      {formatDMY(h.dueOn)}
                    </Link>
                  )}
                  <ReviewBadge state={h.state} status={h.reviewStatus} />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Today is {formatDMY(today)}.</p>
        </CardContent>
      </Card>
    </div>
  );
}


/** What you've asked this client for, and a few things that might be worth asking. */
async function RequestsTab({ clientId, startDate, today, joined }: { clientId: string; startDate: string; today: string; joined: boolean }) {
  const supabase = await createClient();
  const [items, facts] = await Promise.all([listCoachRequests(supabase, { clientId }), joined ? suggestionFacts(supabase, clientId, startDate, today) : Promise.resolve(null)]);
  const suggestions = facts ? suggestRequests(facts) : [];
  return (
    <div className="grid gap-5">
      <AutoRefresh />
      {joined ? (
        <div data-coach-only>
          <SuggestionsPanel clientId={clientId} suggestions={suggestions} />
        </div>
      ) : <p className="text-sm text-muted-foreground">You can ask for things once they have joined.</p>}
      <section aria-labelledby="sent" className="grid gap-2">
        <h2 id="sent" className="text-headline">
          Sent to this client
        </h2>
        <RequestRows items={items} showClient={false} empty="You haven't asked this client for anything yet. Use the Request button above." />
      </section>
    </div>
  );
}
