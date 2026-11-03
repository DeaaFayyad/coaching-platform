import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, localDate, weekStart, type YMD } from "@/lib/format/au";
import type { RiskLevel } from "@/lib/risk/config";
import { buildClientTable, type TableRow } from "@/lib/stats/client-table";

type Db = SupabaseClient<Database>;

/** The numbers behind the coach's client table. Everything is read as the coach, so only their own clients come back. */
export async function loadClientTable(db: Db, clientIds: string[], today: YMD, timeZone: string): Promise<Map<string, TableRow>> {
  if (clientIds.length === 0) return new Map();
  const monday = weekStart(today);
  const [weights, sessions, programs, opened, risk] = await Promise.all([
    db.from("body_metrics").select("client_id, measured_on, weight_kg").in("client_id", clientIds).gte("measured_on", addDays(today, -30)).not("weight_kg", "is", null).order("measured_on").limit(5000),
    db.from("workout_sessions").select("client_id").in("client_id", clientIds).not("completed_at", "is", null).gte("performed_on", monday).limit(5000),
    db.from("programs").select("client_id, schedule_weekdays").in("client_id", clientIds).eq("status", "active").limit(1000),
    db.from("analytics_events").select("client_id, created_at").in("client_id", clientIds).eq("name", "app_opened").gte("created_at", `${addDays(today, -60)}T00:00:00Z`).order("created_at", { ascending: false }).limit(5000),
    db.from("risk_scores").select("client_id, level, score, scored_on").in("client_id", clientIds).order("scored_on", { ascending: false }).limit(2000),
  ]);
  for (const r of [weights, sessions, programs, opened, risk]) if (r.error) throw r.error;

  const doneThisWeek = new Map<string, number>();
  for (const s of sessions.data!) doneThisWeek.set(s.client_id, (doneThisWeek.get(s.client_id) ?? 0) + 1);
  const planned = new Map<string, number>();
  for (const p of programs.data!) if (p.client_id) planned.set(p.client_id, p.schedule_weekdays.length);
  const lastActiveAt = new Map<string, string>();
  for (const o of opened.data!) if (o.client_id && !lastActiveAt.has(o.client_id)) lastActiveAt.set(o.client_id, o.created_at);
  const risks = new Map<string, { level: RiskLevel; score: number }>();
  for (const r of risk.data!) if (!risks.has(r.client_id)) risks.set(r.client_id, { level: r.level as RiskLevel, score: r.score });

  const rows = buildClientTable(
    {
      clients: clientIds.map((id) => ({ id })),
      weights: weights.data!.map((w) => ({ clientId: w.client_id, on: w.measured_on, kg: Number(w.weight_kg) })),
      doneThisWeek,
      plannedPerWeek: planned,
      lastActiveAt,
      risks,
      today,
      timeZone,
    },
    (instant, tz) => localDate(instant, tz),
  );
  return new Map(rows.map((r) => [r.clientId, r]));
}
