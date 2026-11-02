import { todayIn } from "@/lib/format/au";
import { shouldNudge, sentToday } from "@/lib/honest/nudge";
import { log } from "@/lib/logger";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createAdminClient } from "@/lib/supabase/admin";

export interface NudgeStats {
  considered: number;
  sent: number;
}

/**
 * The evening "How did today go?" nudge. Run it every hour (an hourly scheduler is needed: Vercel's free plan only does
 * daily; see the README and .github/workflows/nudges.yml). It sends one quiet in-app notification per client per day,
 * at the time they chose, to people who have not logged yet, and is safe to run twice. Whether someone logged is read
 * here only to decide whether to ask; nothing about it is stored or shown to anyone.
 */
export async function runNudgeJob(now: Date = new Date()): Promise<NudgeStats> {
  const admin = createAdminClient();
  const { data: clients, error } = await admin.from("clients").select("id, profile_id").eq("status", "active").not("profile_id", "is", null).limit(10000);
  if (error) throw error;
  const profileIds = clients.map((c) => c.profile_id as string);
  if (profileIds.length === 0) return { considered: 0, sent: 0 };

  const since = new Date(now.getTime() - 36 * 3600_000).toISOString();
  const [profiles, prefs, nudges] = await Promise.all([
    admin.from("profiles").select("id, timezone").in("id", profileIds).limit(10000),
    admin.from("hub_preferences").select("client_id, quick_log_time, quick_log_nudges").in("client_id", clients.map((c) => c.id)).limit(10000),
    admin.from("notifications").select("recipient_id, created_at").eq("type", "quick_log_nudge").gte("created_at", since).limit(20000),
  ]);
  if (profiles.error) throw profiles.error;
  if (prefs.error) throw prefs.error;
  if (nudges.error) throw nudges.error;

  const tz = new Map(profiles.data.map((p) => [p.id, p.timezone]));
  const prefBy = new Map(prefs.data.map((p) => [p.client_id, p]));
  const nudgedAt = new Map<string, string[]>();
  for (const n of nudges.data) nudgedAt.set(n.recipient_id, [...(nudgedAt.get(n.recipient_id) ?? []), n.created_at]);

  // Who is in their window right now? Only those need the (cheap) lookup of today's quick log.
  const due = clients.flatMap((c) => {
    const zone = tz.get(c.profile_id as string) ?? "Australia/Sydney";
    const pref = prefBy.get(c.id);
    const today = todayIn(zone, now);
    const candidate = shouldNudge({ now, timeZone: zone, preferredTime: (pref?.quick_log_time ?? "19:30").slice(0, 5), enabled: pref?.quick_log_nudges ?? true, loggedToday: false, nudgedToday: (nudgedAt.get(c.profile_id as string) ?? []).some((t) => sentToday(t, zone, today)) });
    return candidate ? [{ clientId: c.id, profileId: c.profile_id as string, today }] : [];
  });
  if (due.length === 0) return { considered: clients.length, sent: 0 };

  const dates = [...new Set(due.map((d) => d.today))];
  const logged = await admin.from("quick_logs").select("client_id, log_date").in("client_id", due.map((d) => d.clientId)).in("log_date", dates).limit(10000);
  if (logged.error) throw logged.error;
  const done = new Set(logged.data.map((l) => `${l.client_id}:${l.log_date}`));

  let sent = 0;
  for (const d of due) {
    if (done.has(`${d.clientId}:${d.today}`)) continue;
    if (await createNotification(d.profileId, notify.quickLogNudge())) sent += 1;
  }
  log.info("job.nudges", { considered: clients.length, sent });
  return { considered: clients.length, sent };
}

