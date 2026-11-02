import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums } from "@/lib/db/types";
import { toJson } from "@/lib/db/json";
import { addDays, localDate, type YMD } from "@/lib/format/au";
import { dayAdherence, isLoggedDay } from "@/lib/nutrition/adherence";
import { RISK_CONFIG, RISK_CONFIG_VERSION, type RiskLevel } from "@/lib/risk/config";
import { scoreClient, type RiskResult } from "@/lib/risk/score";
import type { RiskInput } from "@/lib/risk/signals";
import { getDayViews } from "./nutrition";

type Db = SupabaseClient<Database>;

export interface RiskClient {
  id: string;
  start_date: string;
  goal_type: Enums<"goal_type">;
}

const FOOD_LOOKBACK_DAYS = RISK_CONFIG.adherence.recentDays + RISK_CONFIG.adherence.baselineDays;

/** Reads everything the risk engine needs for one client. Works with the coach's session or the job's service client. */
export async function loadRiskInput(db: Db, client: RiskClient, today: YMD, timeZone: string): Promise<RiskInput> {
  const textsFrom = addDays(today, -RISK_CONFIG.sentiment.windowDays);
  const [checkIns, days, metrics, lastMessage, messageTexts, answerTexts] = await Promise.all([
    db.from("check_ins").select("due_on, state").eq("client_id", client.id).gte("due_on", addDays(today, -RISK_CONFIG.checkIns.lookbackDays)).limit(60),
    getDayViews(db, client.id, addDays(today, -FOOD_LOOKBACK_DAYS), addDays(today, -1)),
    db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", client.id).not("weight_kg", "is", null).gte("measured_on", addDays(today, -56)).order("measured_on").limit(80),
    db.from("messages").select("created_at").eq("client_id", client.id).eq("sender_role", "client").order("created_at", { ascending: false }).limit(1),
    db.from("messages").select("body").eq("client_id", client.id).eq("sender_role", "client").gte("created_at", `${textsFrom}T00:00:00Z`).limit(100),
    db.from("check_in_answers").select("value_text").eq("client_id", client.id).eq("question_type", "text").gte("created_at", `${textsFrom}T00:00:00Z`).limit(100),
  ]);
  for (const r of [checkIns, metrics, lastMessage, messageTexts, answerTexts]) if (r.error) throw r.error;

  const last = lastMessage.data?.[0]?.created_at;
  return {
    today,
    clientSince: client.start_date,
    goalType: client.goal_type,
    checkIns: (checkIns.data ?? []).map((c) => ({ dueOn: c.due_on, state: c.state })),
    foodDays: days.map((d) => ({
      date: d.date,
      logged: isLoggedDay({ entryCount: d.entries.length, total: d.totals.total }),
      adherence: d.targets && isLoggedDay({ entryCount: d.entries.length, total: d.totals.total }) ? dayAdherence(d.totals.total, d.targets).score : null,
    })),
    weights: (metrics.data ?? []).map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) })),
    lastClientMessageOn: last ? localDate(last, timeZone) : null,
    recentClientTexts: [...(messageTexts.data ?? []).map((m) => m.body), ...(answerTexts.data ?? []).map((a) => a.value_text ?? "")].filter((t) => t.trim() !== ""),
  };
}

export interface StoredRisk {
  clientId: string;
  scoredOn: YMD;
  score: number;
  level: RiskLevel;
  reason: string;
  signals: RiskResult["signals"];
}

export async function scoreAndStore(db: Db, coachId: string, client: RiskClient, today: YMD, timeZone: string): Promise<StoredRisk> {
  const result = scoreClient(await loadRiskInput(db, client, today, timeZone));
  const { error } = await db.from("risk_scores").upsert(
    { client_id: client.id, coach_id: coachId, scored_on: today, score: result.score, level: result.level, signals: toJson(result.signals), reason: result.reason, config_version: result.configVersion },
    { onConflict: "client_id,scored_on" },
  );
  if (error) throw error;
  return { clientId: client.id, scoredOn: today, score: result.score, level: result.level, reason: result.reason, signals: result.signals };
}

/** Most scores a page view will compute itself before leaving the rest to the daily job. */
export const MAX_LAZY_SCORES = 25;

/**
 * Today's score for each client. The daily job normally has them ready; any that are missing (a new client, the
 * job not set up yet, a freshly seeded demo) are calculated here, up to a limit, and saved.
 */
export async function ensureRiskScores(db: Db, coachId: string, clients: RiskClient[], today: YMD, timeZone: string): Promise<Map<string, StoredRisk>> {
  const out = new Map<string, StoredRisk>();
  if (clients.length === 0) return out;
  const { data, error } = await db.from("risk_scores").select("client_id, scored_on, score, level, reason, signals, config_version").in("client_id", clients.map((c) => c.id)).eq("scored_on", today).limit(1000);
  if (error) throw error;
  for (const r of data) {
    // A score written under an older rule set is recalculated so the explanation matches the current rules.
    if (r.config_version !== RISK_CONFIG_VERSION) continue;
    out.set(r.client_id, { clientId: r.client_id, scoredOn: r.scored_on, score: r.score, level: r.level, reason: r.reason, signals: parseSignals(r.signals) });
  }
  const missing = clients.filter((c) => !out.has(c.id)).slice(0, MAX_LAZY_SCORES);
  const computed = await Promise.all(missing.map((c) => scoreAndStore(db, coachId, c, today, timeZone).catch(() => null)));
  for (const s of computed) if (s) out.set(s.clientId, s);
  return out;
}

export function parseSignals(json: unknown): RiskResult["signals"] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((s) => {
    const o = s as { id?: unknown; points?: unknown; detail?: unknown };
    return typeof o.id === "string" && typeof o.points === "number" && typeof o.detail === "string" ? [{ id: o.id as RiskResult["signals"][number]["id"], points: o.points, detail: o.detail }] : [];
  });
}
