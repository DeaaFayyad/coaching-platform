import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon, UsersIcon } from "lucide-react";
import { AddClientDialog } from "@/components/coach/add-client-dialog";
import { GOAL_LABEL, InviteBadge, StatusBadge } from "@/components/coach/client-badges";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireCoach } from "@/lib/auth/session";
import { listClients } from "@/lib/data/clients";
import { formatDMY } from "@/lib/format/au";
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
  await requireCoach();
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
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Goal</TableHead>
                <TableHead className="hidden lg:table-cell">Tags</TableHead>
                <TableHead className="hidden sm:table-cell">Started</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/coach/clients/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                      {c.full_name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{c.email}</div>
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      <StatusBadge status={c.status} />
                      <InviteBadge state={c.invite} />
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div>{GOAL_LABEL[c.goal_type]}</div>
                    {c.goal_text ? <div className="max-w-64 truncate text-xs text-muted-foreground">{c.goal_text}</div> : null}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <span className="flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <Badge key={t} variant="outline">
                          {t}
                        </Badge>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{formatDMY(c.start_date)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
