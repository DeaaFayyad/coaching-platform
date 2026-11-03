import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon, UsersIcon } from "lucide-react";
import { AddClientDialog } from "@/components/coach/add-client-dialog";
import { ClientsTable } from "@/components/coach/clients-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Input } from "@/components/ui/input";
import { requireCoach } from "@/lib/auth/session";
import { loadClientTable } from "@/lib/data/client-table";
import { listClients } from "@/lib/data/clients";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Clients" };

const FILTERS = [
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "archived", label: "Archived" },
  { key: "all", label: "All" },
] as const;

type Filter = (typeof FILTERS)[number]["key"];

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const ctx = await requireCoach();
  const params = await searchParams;
  const filter: Filter = FILTERS.some((f) => f.key === params.status) ? (params.status as Filter) : "active";
  const q = (params.q ?? "").trim().slice(0, 80).toLowerCase();

  const supabase = await createClient();
  const all = await listClients(supabase);
  const counts = {
    active: all.filter((c) => c.status === "active").length,
    paused: all.filter((c) => c.status === "paused").length,
    archived: all.filter((c) => c.status === "archived").length,
    all: all.length,
  };

  // Filtering happens here, not in SQL: no query-string interpolation, and a coach has tens of clients.
  const rows = all
    .filter((c) => filter === "all" || c.status === filter)
    .filter((c) => !q || c.full_name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase().includes(q)));

  // The numbers beside each name (weight trend, this week, last active, risk) for the clients being shown.
  const stats = await loadClientTable(supabase, rows.map((c) => c.id), todayIn(ctx.profile.timezone), ctx.profile.timezone);

  const href = (status: Filter) => {
    const p = new URLSearchParams();
    if (status !== "active") p.set("status", status);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/coach/clients?${s}` : "/coach/clients";
  };

  return (
    <>
      <PageHeader title="Clients" description={`${counts.active} active · ${counts.paused} paused`} actions={<AddClientDialog />} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={href(f.key)}
              aria-current={filter === f.key ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                filter === f.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {f.label} <span className="tabular-nums opacity-70">{counts[f.key]}</span>
            </Link>
          ))}
        </nav>
        <form action="/coach/clients" role="search" className="relative w-full sm:w-64">
          {filter !== "active" ? <input type="hidden" name="status" value={filter} /> : null}
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search name, email or tag" aria-label="Search clients" className="pl-8" />
        </form>
      </div>

      {all.length === 0 ? (
        <EmptyState icon={UsersIcon} title="No clients yet" description="Add a client to send their invite." action={<AddClientDialog label="Add your first client" />} />
      ) : rows.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No matching clients" description="Try a different filter or search." />
      ) : (
        <ClientsTable clients={rows} stats={stats} />
      )}
    </>
  );
}
