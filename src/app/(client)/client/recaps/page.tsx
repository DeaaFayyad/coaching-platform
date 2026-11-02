import type { Metadata } from "next";
import { AwardIcon } from "lucide-react";
import Link from "next/link";
import { PageBack } from "@/components/honest/page-back";
import { EmptyState } from "@/components/shared/empty-state";
import { requireClient } from "@/lib/auth/session";
import { listClientRecaps } from "@/lib/data/recaps-read";
import { formatDMY } from "@/lib/format/au";
import { periodLabel } from "@/lib/recaps/lines";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My recaps" };

export default async function RecapsPage() {
  const ctx = await requireClient();
  const recaps = await listClientRecaps(await createClient(), ctx.client.id);
  const first = ctx.coachName.split(/\s+/)[0];
  return (
    <div className="grid gap-5">
      <PageBack href="/client/progress" label="Progress" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My recaps</h1>
        <p className="text-sm text-muted-foreground">A look back at each month, from {first}. Share one if you like; it&apos;s your choice what goes on it.</p>
      </div>
      {recaps.length === 0 ? (
        <EmptyState icon={AwardIcon} title="Your first recap is coming" description={`${first} will send your first one at day 30, then every month after that.`} />
      ) : (
        <ul className="grid gap-3">
          {recaps.map((r) => (
            <li key={r.id}>
              <Link href={`/client/recaps/${r.id}`} className="grid gap-0.5 rounded-xl border p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="font-semibold">{r.dayNumber}-day recap</span>
                <span className="text-sm text-muted-foreground">{r.stats ? periodLabel(r.stats) : `${formatDMY(r.periodStart)} to ${formatDMY(r.periodEnd)}`}</span>
                <span className="mt-1 text-sm">{r.caption}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
