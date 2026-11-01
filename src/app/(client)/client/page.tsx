import type { Metadata } from "next";
import { CalendarCheckIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { requireClient } from "@/lib/auth/session";
import { formatDMY, todayIn } from "@/lib/format/au";

export const metadata: Metadata = { title: "Today" };

export default async function ClientTodayPage() {
  const ctx = await requireClient();
  const firstName = ctx.client.full_name.split(/\s+/)[0];
  const today = todayIn(ctx.profile.timezone);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hi {firstName}</h1>
        <p className="text-sm text-muted-foreground">{formatDMY(today)}</p>
      </div>
      <EmptyState
        icon={CalendarCheckIcon}
        title="Nothing scheduled yet"
        description={`${ctx.coachName} will add your training, meals and check-ins here. You'll get an email when something is ready.`}
      />
    </div>
  );
}
