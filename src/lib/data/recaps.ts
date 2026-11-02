import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { toJson } from "@/lib/db/json";
import type { YMD } from "@/lib/format/au";
import { defaultCaption, dueRecapDay, recapPeriod, recapStatsFrom, worthMaking } from "@/lib/recaps/stats";
import { assembleHub } from "@/lib/stats/assemble";
import { loadJobRaw } from "./hub";

type Db = SupabaseClient<Database>;

/**
 * Makes the recap that is due for a client, if there is one and there is something to celebrate (a month with no training
 * gets no recap). Safe to run any number of times: one row per client and day number, and a discarded one stays discarded.
 * Runs as the service role from the daily job; the new recap is a DRAFT the coach must release.
 */
export async function generateRecapIfDue(db: Db, p: { clientId: string; coachId: string; startDate: YMD; today: YMD; coachFirstName: string }): Promise<"created" | "exists" | "skipped"> {
  const dayNumber = dueRecapDay(p.startDate, p.today);
  if (dayNumber === null) return "skipped";
  const existing = await db.from("recaps").select("id").eq("client_id", p.clientId).eq("day_number", dayNumber).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return "exists";

  const { periodStart } = recapPeriod(p.startDate, dayNumber);
  const raw = await loadJobRaw(db, { clientId: p.clientId, startDate: p.startDate, today: p.today, range: "custom", customFrom: periodStart, withBody: true });
  const computed = assembleHub(raw);
  const milestones = await db.from("milestones").select("title, achieved_on").eq("client_id", p.clientId).gte("achieved_on", periodStart).limit(100);
  if (milestones.error) throw milestones.error;
  const stats = recapStatsFrom({ raw, computed, dayNumber, milestones: milestones.data.map((m) => ({ title: m.title, achievedOn: m.achieved_on })) });
  if (!worthMaking(stats)) return "skipped";

  const { error } = await db.from("recaps").insert({
    client_id: p.clientId,
    coach_id: p.coachId,
    day_number: dayNumber,
    period_start: stats.periodStart,
    period_end: stats.periodEnd,
    stats: toJson(stats),
    caption: defaultCaption(stats, p.coachFirstName),
    caption_ai: false,
    status: "draft",
  });
  if (error?.code === "23505") return "exists"; // raced with another run
  if (error) throw error;
  await db.from("analytics_events").insert({ user_id: p.coachId, client_id: p.clientId, name: "recap_generated", props: { day: dayNumber } });
  return "created";
}
