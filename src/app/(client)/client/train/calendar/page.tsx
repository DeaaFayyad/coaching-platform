import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { MonthCalendar } from "@/components/training/month-calendar";
import { requireClient } from "@/lib/auth/session";
import { getCalendarMonth } from "@/lib/data/history";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";
import { monthStartOf } from "@/lib/training/calendar";

export const metadata: Metadata = { title: "Workout calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requireClient();
  const { month } = await searchParams;
  const today = todayIn(ctx.profile.timezone);
  const monthStart = monthStartOf(month, today);
  const supabase = await createClient();
  const days = await getCalendarMonth(supabase, ctx.client.id, monthStart);
  return (
    <div className="grid gap-4">
      <Link href="/client/train" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden /> Train
      </Link>
      <h1 className="text-title">Workout calendar</h1>
      <MonthCalendar monthStart={monthStart} today={today} days={days} basePath="/client/train/calendar" sessionHref={(id) => `/client/train/session/${id}`} />
    </div>
  );
}
