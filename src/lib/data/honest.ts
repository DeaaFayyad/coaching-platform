import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, daysBetween, weekStart, type YMD } from "@/lib/format/au";
import { LOG_REASONS, LOG_STATES, type LogReason, type LogState, type Visibility } from "@/lib/honest/constants";
import { isReleased, type ReleaseMode } from "@/lib/honest/release";
import { weekSummaryLines, type WeekSummaryInput } from "@/lib/honest/week-summary";
import { movingAverage } from "@/lib/progress/moving-average";
import type { DayTotalsRow } from "@/lib/stats/food-weeks";

type Db = SupabaseClient<Database>;

export interface QuickLogView {
  id: string;
  date: YMD;
  training: LogState | null;
  nutrition: LogState | null;
  reasons: LogReason[];
  note: string | null;
  visibility: Visibility;
  createdAt: string;
}

export interface JournalView {
  id: string;
  body: string;
  visibility: Visibility;
  themes: string[];
  createdAt: string;
  /** Client side only: has the coach been able to read this? (The database decides what they can read.) */
  released?: boolean;
}

const asState = (v: string | null): LogState | null => ((LOG_STATES as readonly string[]).includes(v ?? "") ? (v as LogState) : null);
const asReasons = (v: string[]): LogReason[] => v.filter((r): r is LogReason => (LOG_REASONS as readonly string[]).includes(r));

const toQuickLog = (r: Database["public"]["Tables"]["quick_logs"]["Row"]): QuickLogView => ({
  id: r.id,
  date: r.log_date,
  training: asState(r.training),
  nutrition: asState(r.nutrition),
  reasons: asReasons(r.reasons),
  note: r.note,
  visibility: r.visibility === "private" ? "private" : "coach",
  createdAt: r.created_at,
});

const toJournal = (r: Database["public"]["Tables"]["journal_entries"]["Row"]): JournalView => ({ id: r.id, body: r.body, visibility: r.visibility === "private" ? "private" : "coach", themes: r.themes, createdAt: r.created_at });

/** The client's own quick logs since a date, newest first. */
export async function listQuickLogs(db: Db, clientId: string, from: YMD): Promise<QuickLogView[]> {
  const { data, error } = await db.from("quick_logs").select("*").eq("client_id", clientId).gte("log_date", from).order("log_date", { ascending: false }).limit(120);
  if (error) throw error;
  return data.map(toQuickLog);
}

export interface ReleaseView {
  mode: ReleaseMode;
  /** Has the coach been able to read a shared entry written at this moment? (Display only; the database decides access.) */
  released: (createdAt: string) => boolean;
}

/**
 * When the signed-in client's coach reads what they share. The client cannot read the coach's settings, so a reviewed
 * function says; together with their own check-ins that is enough to tell them truthfully where each note stands.
 */
export async function getReleaseView(db: Db, clientId: string, p: { today: YMD; timeZone: string }): Promise<ReleaseView> {
  const [mode, checkIns] = await Promise.all([db.rpc("my_journal_release"), db.from("check_ins").select("due_on, state").eq("client_id", clientId).gte("due_on", addDays(p.today, -120)).limit(60)]);
  if (mode.error) throw mode.error;
  if (checkIns.error) throw checkIns.error;
  const m: ReleaseMode = mode.data === "immediately" ? "immediately" : "at_check_in";
  const due = checkIns.data.map((c) => ({ dueOn: c.due_on, state: c.state }));
  return { mode: m, released: (createdAt) => isReleased({ createdAt, mode: m, checkIns: due, today: p.today, timeZone: p.timeZone }) };
}

/** The client's own journal, newest first, each shared entry marked with whether the coach could read it yet. */
export async function listJournal(db: Db, clientId: string, release: ReleaseView, limit = 60): Promise<JournalView[]> {
  const { data, error } = await db.from("journal_entries").select("*").eq("client_id", clientId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return data.map((r) => ({ ...toJournal(r), released: r.visibility === "coach" && release.released(r.created_at) }));
}

/** What a coach can read of one client's shared notes. RLS decides: sealed and private entries are simply not returned. */
export async function listSharedNotes(db: Db, clientId: string, sinceIso: string): Promise<{ journal: JournalView[]; quickLogs: QuickLogView[] }> {
  const [journal, quickLogs] = await Promise.all([
    db.from("journal_entries").select("*").eq("client_id", clientId).eq("visibility", "coach").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(40),
    db.from("quick_logs").select("*").eq("client_id", clientId).eq("visibility", "coach").gte("created_at", sinceIso).order("log_date", { ascending: false }).limit(40),
  ]);
  if (journal.error) throw journal.error;
  if (quickLogs.error) throw quickLogs.error;
  return { journal: journal.data.map(toJournal), quickLogs: quickLogs.data.map(toQuickLog) };
}

export interface LogActivity {
  daysLogged: number;
  lastLoggedOn: YMD | null;
}

/** THAT each client logged (never what), for the coach's overview and risk signals. Counts shared logs only. */
export async function quickLogActivity(db: Db, clientIds: string[], from: YMD): Promise<Map<string, LogActivity>> {
  if (clientIds.length === 0) return new Map();
  const { data, error } = await db.rpc("quick_log_activity", { p_client_ids: clientIds, p_from: from });
  if (error) throw error;
  const rows = (data ?? []) as unknown as { client_id: string; days_logged: number; last_logged_on: string | null }[];
  return new Map(rows.map((r) => [r.client_id, { daysLogged: r.days_logged, lastLoggedOn: r.last_logged_on }]));
}

/** The client's week so far, for the top of the check-in. Their own data, shown to them. */
export async function getWeekSummary(db: Db, p: { clientId: string; today: YMD; plannedSessions: number }): Promise<{ lines: string[]; latestWeightKg: number | null }> {
  const ws = weekStart(p.today);
  const [training, totals, weights, logs] = await Promise.all([
    db.rpc("hub_training", { p_client_id: p.clientId, p_since: ws }),
    db.rpc("nutrition_day_totals", { p_client_ids: [p.clientId], p_from: ws, p_to: p.today }),
    db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", p.clientId).not("weight_kg", "is", null).gte("measured_on", addDays(p.today, -14)).order("measured_on").limit(40),
    listQuickLogs(db, p.clientId, ws),
  ]);
  if (training.error) throw training.error;
  if (totals.error) throw totals.error;
  if (weights.error) throw weights.error;

  const sessions = ((training.data ?? { sessions: [] }) as { sessions: { date: string }[] }).sessions.filter((s) => s.date >= ws && s.date <= p.today);
  const foodDays = ((totals.data ?? []) as unknown as DayTotalsRow[]).filter((t) => Number(t.entry_count) > 0).length;
  const points = weights.data.map((w) => ({ date: w.measured_on, weightKg: Number(w.weight_kg) }));
  const avg = movingAverage(points).filter((x) => x.average !== null).at(-1)?.average ?? null;
  // Only today's weigh-in is offered as an answer: submitting records a weigh-in for today, so an older one would be re-dated.
  const weighedToday = points.find((w) => w.date === p.today);

  const input: WeekSummaryInput = {
    sessionsDone: sessions.length,
    sessionsPlanned: p.plannedSessions,
    foodDaysLogged: foodDays,
    daysSoFar: daysBetween(ws, p.today) + 1,
    weightAverageKg: avg,
    quickLogs: logs.filter((l) => l.date >= ws).sort((a, b) => a.date.localeCompare(b.date)).map((l) => ({ date: l.date, training: l.training, nutrition: l.nutrition, reasons: l.reasons })),
  };
  return { lines: weekSummaryLines(input), latestWeightKg: weighedToday?.weightKg ?? null };
}
