import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, type YMD } from "@/lib/format/au";
import { detectPatterns, selfVsData, topReasons, type Mismatch, type Pattern, type WeekLog } from "@/lib/honest/patterns";
import type { DayTotalsRow } from "@/lib/stats/food-weeks";
import { listSharedNotes, type JournalView, type QuickLogView } from "./honest";

type Db = SupabaseClient<Database>;

export interface WeekData {
  from: YMD;
  to: YMD;
  /** Only what the coach may read: shared, released quick logs. Sealed and "Just for me" entries are not here, by RLS. */
  logs: WeekLog[];
  notes: { journal: JournalView[]; quickLogs: QuickLogView[] };
  sessionDates: YMD[];
  foodLoggedDates: YMD[];
  scheduledWeekdays: number[];
  sessionsThisWeek: number;
  foodDaysThisWeek: number;
  patterns: Pattern[];
  mismatches: Mismatch[];
  reasons: { reason: string; label: string; count: number }[];
}

/**
 * The fortnight ending on `to`, as a coach can see it, with the patterns the rules find in it. Runs as the signed-in
 * coach: row-level security is what keeps a sealed or "Just for me" entry out, and `listSharedNotes` asks only for
 * shared ones as well. No AI is involved here; the AI features receive the result, they do not fetch it.
 */
export async function loadWeek(db: Db, clientId: string, to: YMD): Promise<WeekData> {
  const from = addDays(to, -13);
  const weekFrom = addDays(to, -6);
  const [notes, training, totals, program] = await Promise.all([
    listSharedNotes(db, clientId, `${from}T00:00:00Z`),
    db.rpc("hub_training", { p_client_id: clientId, p_since: from }),
    db.rpc("nutrition_day_totals", { p_client_ids: [clientId], p_from: from, p_to: to }),
    db.from("programs").select("schedule_weekdays").eq("client_id", clientId).eq("status", "active").maybeSingle(),
  ]);
  if (training.error) throw training.error;
  if (totals.error) throw totals.error;
  if (program.error) throw program.error;

  const logs: WeekLog[] = notes.quickLogs.filter((q) => q.date >= from && q.date <= to).map((q) => ({ date: q.date, training: q.training, nutrition: q.nutrition, reasons: q.reasons }));
  const sessionDates = ((training.data ?? { sessions: [] }) as { sessions: { date: string }[] }).sessions.map((s) => s.date).filter((d) => d >= from && d <= to);
  const foodLoggedDates = ((totals.data ?? []) as unknown as DayTotalsRow[]).filter((t) => Number(t.entry_count) > 0).map((t) => t.log_date);
  const scheduledWeekdays = program.data?.schedule_weekdays ?? [];

  return {
    from,
    to,
    logs,
    notes: { journal: notes.journal.filter((j) => j.createdAt >= `${from}T00:00:00Z`), quickLogs: notes.quickLogs },
    sessionDates,
    foodLoggedDates,
    scheduledWeekdays,
    sessionsThisWeek: sessionDates.filter((d) => d >= weekFrom).length,
    foodDaysThisWeek: foodLoggedDates.filter((d) => d >= weekFrom).length,
    patterns: detectPatterns(logs),
    mismatches: selfVsData({ logs, sessionDates, scheduledWeekdays, foodLoggedDates, today: to }),
    reasons: topReasons(logs, 4),
  };
}
