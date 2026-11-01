import type { Metadata } from "next";
import Link from "next/link";
import { UsersIcon } from "lucide-react";
import { AddClientDialog } from "@/components/coach/add-client-dialog";
import { InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCoach } from "@/lib/auth/session";
import { listClients } from "@/lib/data/clients";
import { daysBetween, formatDMY, todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Today" };

export default async function CoachTodayPage() {
  const ctx = await requireCoach();
  const supabase = await createClient();
  const clients = await listClients(supabase);
  const today = todayIn(ctx.profile.timezone);

  const active = clients.filter((c) => c.status === "active");
  const paused = clients.filter((c) => c.status === "paused");
  const awaiting = clients.filter((c) => c.invite === "pending");
  const startingSoon = clients.filter((c) => c.status === "active" && daysBetween(today, c.start_date) >= 0 && daysBetween(today, c.start_date) <= 7);
  const recent = [...clients].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);

  const stats = [
    { label: "Active clients", value: active.length },
    { label: "Paused", value: paused.length },
    { label: "Invites waiting", value: awaiting.length },
  ];

  return (
    <>
      <PageHeader title="Today" description={`${formatDMY(today)} · ${ctx.profile.full_name}`} actions={<AddClientDialog />} />

      {clients.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="Add your first client"
          description="Invite a client by email. They set a password from the link, and everything they log shows up here."
          action={<AddClientDialog label="Add your first client" />}
        />
      ) : (
        <div className="grid gap-6">
          <dl className="grid gap-4 sm:grid-cols-3">
            {stats.map((s) => (
              <Card key={s.label}>
                <CardContent className="grid gap-1 pt-4">
                  <dt className="text-sm text-muted-foreground">{s.label}</dt>
                  <dd className="text-3xl font-semibold tabular-nums">{s.value}</dd>
                </CardContent>
              </Card>
            ))}
          </dl>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Starting this week</CardTitle>
                <CardDescription>Clients whose start date is in the next 7 days.</CardDescription>
              </CardHeader>
              <CardContent>
                {startingSoon.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No one is starting this week.</p>
                ) : (
                  <ul className="grid gap-2">
                    {startingSoon.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                        <Link href={`/coach/clients/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                          {c.full_name}
                        </Link>
                        <span className="text-muted-foreground">{formatDMY(c.start_date)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recently added</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-2">
                  {recent.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <Link href={`/coach/clients/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                        {c.full_name}
                      </Link>
                      <span className="flex items-center gap-2">
                        <InviteBadge state={c.invite} />
                        <StatusBadge status={c.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
