import type { Metadata } from "next";
import { TodayDashboardView } from "@/components/coach/today-dashboard";
import { aiAvailability } from "@/lib/ai/runtime";
import { requireCoach } from "@/lib/auth/session";
import { getTodayDashboard } from "@/lib/data/dashboard";
import { todayIn } from "@/lib/format/au";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Today" };

/** "Write it in my voice" on a milestone calls the model from this page. */
export const maxDuration = 120;

export default async function CoachTodayPage() {
  const ctx = await requireCoach();
  const today = todayIn(ctx.profile.timezone);
  const db = await createClient();
  const [d, ai] = await Promise.all([getTodayDashboard(db, ctx.coach.id, today, ctx.profile.timezone), aiAvailability(db, ctx.coach.id)]);
  return <TodayDashboardView d={d} today={today} fullName={ctx.profile.full_name} timeZone={ctx.profile.timezone} aiAvailable={ai.ok} />;
}
