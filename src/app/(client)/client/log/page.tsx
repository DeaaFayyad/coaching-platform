import type { Metadata } from "next";
import { PageBack } from "@/components/honest/page-back";
import { QuickLogForm, type DayLog } from "@/components/honest/quick-log-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireClient } from "@/lib/auth/session";
import { getReleaseView, listQuickLogs } from "@/lib/data/honest";
import { addDays, formatWeekdayDM, todayIn } from "@/lib/format/au";
import { LOG_REASON_LABELS, LOG_STATE_LABELS } from "@/lib/honest/constants";
import { canStillEdit } from "@/lib/honest/release";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "How did today go?" };

export default async function QuickLogPage() {
  const ctx = await requireClient();
  const db = await createClient();
  const today = todayIn(ctx.profile.timezone);
  const yesterday = addDays(today, -1);
  const release = await getReleaseView(db, ctx.client.id, { today, timeZone: ctx.profile.timezone });
  const logs = await listQuickLogs(db, ctx.client.id, addDays(today, -13));
  const now = new Date();

  const saved: Record<string, DayLog | undefined> = {};
  for (const l of logs.filter((x) => x.date >= yesterday)) {
    const released = l.visibility === "coach" && release.released(l.createdAt);
    saved[l.date] = { id: l.id, training: l.training, nutrition: l.nutrition, reasons: l.reasons, note: l.note, visibility: l.visibility, locked: released && !canStillEdit({ createdAt: l.createdAt, now, released }) };
  }
  const first = ctx.coachName.split(/\s+/)[0];

  return (
    <div className="grid gap-5">
      <PageBack href="/client" label="Today" />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">How did today go?</h1>
        <p className="text-sm text-muted-foreground">Ten seconds. Real days have good and hard bits, and {first} would rather hear about both.</p>
      </div>

      <QuickLogForm today={today} yesterday={yesterday} saved={saved} coachName={ctx.coachName} release={release.mode} />

      {logs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">The last two weeks</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {logs.map((l) => (
                <li key={l.id} className="grid gap-0.5 py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{formatWeekdayDM(l.date, true)}</span>
                    {l.visibility === "private" ? <Badge variant="outline">Just for me</Badge> : null}
                  </div>
                  <span className="text-muted-foreground">
                    {[l.training ? `Training: ${LOG_STATE_LABELS[l.training].toLowerCase()}` : null, l.nutrition ? `Food: ${LOG_STATE_LABELS[l.nutrition].toLowerCase()}` : null].filter(Boolean).join(" · ")}
                    {l.reasons.length ? ` · ${l.reasons.map((r) => LOG_REASON_LABELS[r].toLowerCase()).join(", ")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
