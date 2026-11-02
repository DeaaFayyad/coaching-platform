import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { getDayViews } from "@/lib/data/nutrition";
import { addDays, type YMD } from "@/lib/format/au";
import { weeklySummary } from "@/lib/nutrition/adherence";
import { weightTrend } from "@/lib/progress/moving-average";
import type { DigestStats } from "./types";

type Db = SupabaseClient<Database>;

/** The numbers for one client's week. Computed here, by code: the AI is only ever handed these, never asked for them. */
export async function loadDigestStats(db: Db, clientId: string, week: YMD): Promise<DigestStats> {
  const end = addDays(week, 6);
  const [sessions, program, days, metrics, checkIns] = await Promise.all([
    db.from("workout_sessions").select("id", { count: "exact", head: true }).eq("client_id", clientId).gte("performed_on", week).lte("performed_on", end).not("completed_at", "is", null),
    db.from("programs").select("schedule_weekdays").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    getDayViews(db, clientId, week, end),
    db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", clientId).not("weight_kg", "is", null).gte("measured_on", addDays(week, -42)).lte("measured_on", end).order("measured_on").limit(80),
    db.from("check_ins").select("state").eq("client_id", clientId).gte("due_on", week).lte("due_on", end),
  ]);
  if (sessions.error) throw sessions.error;
  if (program.error) throw program.error;
  if (metrics.error) throw metrics.error;
  if (checkIns.error) throw checkIns.error;

  const summary = weeklySummary(days.map((d) => ({ date: d.date, entryCount: d.entries.length, total: d.totals.total, targets: d.targets })));
  const trend = weightTrend(metrics.data.map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) })));
  const planned = program.data?.schedule_weekdays.length ?? 0;
  const states = checkIns.data.map((c) => c.state);
  return {
    weekStart: week,
    sessionsCompleted: sessions.count ?? 0,
    sessionsPlanned: planned > 0 ? planned : null,
    daysLogged: summary.daysLogged,
    adherencePct: summary.adherencePct,
    weightChangeKg: trend.change7,
    checkIn: states.includes("submitted") ? "submitted" : states.includes("missed") ? "missed" : "none",
  };
}
