import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, ChevronRightIcon, SendIcon } from "lucide-react";
import { RequestsCard } from "@/components/client/requests/requests-card";
import { EmptyState } from "@/components/shared/empty-state";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { requireClient } from "@/lib/auth/session";
import { listClientRequests } from "@/lib/data/requests";
import { formatDMY, todayIn } from "@/lib/format/au";
import { needsAnswer } from "@/lib/requests/rules";
import { CLIENT_STATUS } from "@/lib/requests/spec";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Requests" };

export default async function ClientRequestsPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const all = await listClientRequests(supabase, ctx.client.id);
  const waiting = all.filter(needsAnswer);
  const rest = all.filter((r) => !needsAnswer(r));

  return (
    <div className="grid gap-5">
      <AutoRefresh />
      <Link href="/client" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Today
      </Link>
      <div>
        <h1 className="text-title">Requests</h1>
        <p className="text-sm text-muted-foreground">Things {ctx.coachName.split(/\s+/)[0]} has asked for, and what you&apos;ve sent.</p>
      </div>

      {all.length === 0 ? <EmptyState icon={SendIcon} title="Nothing asked for right now" description={`When ${ctx.coachName.split(/\s+/)[0]} would like a video, a photo or a few words, it shows up here.`} /> : null}

      <RequestsCard requests={waiting} today={todayIn(ctx.profile.timezone)} coachName={ctx.coachName} max={50} allHref={null} heading="Ready when you are" />

      {rest.length > 0 ? (
        <section aria-labelledby="sent" className="grid gap-2">
          <h2 id="sent" className="text-headline">
            Sent
          </h2>
          <ul className="grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10">
            {rest.map((r) => (
              <li key={r.id}>
                <Link href={`/client/requests/${r.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate text-body font-medium">{r.title}</span>
                    <span className="truncate text-caption text-muted-foreground">
                      {CLIENT_STATUS[r.status]} · asked {formatDMY(r.createdAt.slice(0, 10))}
                    </span>
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
