import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, weekStart, type YMD } from "@/lib/format/au";
import { buildOverview, FOOD_WINDOW_DAYS, type ClientOverview } from "./overview-model";

type Db = SupabaseClient<Database>;

/** Seven small reads, in parallel, for the top of a client's page. Runs as the coach, so RLS applies. */
export async function getClientOverview(db: Db, clientId: string, today: YMD, timeZone: string): Promise<ClientOverview> {
  const [checkIn, program, sessions, food, weights, message, risk] = await Promise.all([
    db.from("check_ins").select("due_on, state, submitted_at").eq("client_id", clientId).lte("due_on", today).order("due_on", { ascending: false }).limit(1).maybeSingle(),
    db.from("programs").select("schedule_weekdays").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    db.from("workout_sessions").select("performed_on").eq("client_id", clientId).not("completed_at", "is", null).gte("performed_on", weekStart(today)).lte("performed_on", today).limit(50),
    db.from("food_log_entries").select("log_date").eq("client_id", clientId).gte("log_date", addDays(today, -(FOOD_WINDOW_DAYS - 1))).lte("log_date", today).limit(2000),
    db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", clientId).not("weight_kg", "is", null).gte("measured_on", addDays(today, -60)).order("measured_on").limit(80),
    db.from("messages").select("sender_role, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("risk_scores").select("score, level, reason").eq("client_id", clientId).order("scored_on", { ascending: false }).limit(1).maybeSingle(),
  ]);
  for (const r of [checkIn, program, sessions, food, weights, message, risk]) if (r.error) throw r.error;

  return buildOverview(
    {
      checkIn: checkIn.data,
      programWeekdays: program.data?.schedule_weekdays ?? null,
      sessionDates: (sessions.data ?? []).map((s) => s.performed_on),
      foodDates: (food.data ?? []).map((f) => f.log_date),
      weights: weights.data ?? [],
      lastMessage: message.data,
      risk: risk.data,
    },
    today,
    timeZone,
  );
}
