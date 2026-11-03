import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { RecordsView } from "@/components/training/records-view";
import { requireClient } from "@/lib/auth/session";
import { getRecordsData } from "@/lib/data/history";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Records" };

export default async function RecordsPage() {
  const ctx = await requireClient();
  const supabase = await createClient();
  const data = await getRecordsData(supabase, ctx.client.id);
  return (
    <div className="grid gap-4">
      <Link href="/client/train" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Train
      </Link>
      <div>
        <h1 className="text-title">Records</h1>
        <p className="text-sm text-muted-foreground">
          Your best at everything you&apos;ve logged, from {data.sessions} {data.sessions === 1 ? "workout" : "workouts"}.
        </p>
      </div>
      <RecordsView data={data} />
    </div>
  );
}
