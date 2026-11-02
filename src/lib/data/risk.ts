import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums, Tables } from "@/lib/db/types";
import { toJson } from "@/lib/db/json";
import { addDays, localDate, type YMD } from "@/lib/format/au";
import { dayAdherence, isLoggedDay } from "@/lib/nutrition/adherence";
import { resolveDayType, targetsFor } from "@/lib/nutrition/day-type";
import { log } from "@/lib/logger";
import { RISK_CONFIG, RISK_CONFIG_VERSION, type RiskLevel } from "@/lib/risk/config";
import { scoreClient, type RiskResult } from "@/lib/risk/score";
import type { RiskInput } from "@/lib/risk/signals";
import { rowToTarget } from "./nutrition";

type Db = SupabaseClient<Database>;

export interface RiskClient {
  id: string;
  start_date: string;
  goal_type: Enums<"goal_type">;
}

const FOOD_LOOKBACK_DAYS = RISK_CONFIG.adherence.recentDays + RISK_CONFIG.adherence.baselineDays;
/** Clients per batch. Each batch is ten requests whatever its size, and stays well under the API's 1,000 rows per response. */
export const RISK_BATCH_SIZE = 10;
/** How far back "the last message" looks. A client silent for longer than this is as at-risk as it gets anyway. */
const LAST_MESSAGE_LOOKBACK_DAYS = 120;

type TotalsRow = { client_id: string; log_date: string; entry_count: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number };

/** Everything read for one batch of clients, as returned by the database. */
export interface RiskRows {
  checkIns: { client_id: string; due_on: string; state: "pending" | "submitted" | "missed" }[];
  totals: TotalsRow[];
  logs: { client_id: string; log_date: string; day_type_override: Enums<"day_type"> | null }[];
  targets: Tables<"nutrition_targets">[];
  programs: { client_id: string; schedule_weekdays: number[] }[];
  sessions: { client_id: string; performed_on: string }[];
  weights: { client_id: string; measured_on: string; weight_kg: number | string }[];
  clientMessages: { client_id: string; created_at: string }[];
  messageTexts: { client_id: string; body: string }[];
  answerTexts: { client_id: string; value_text: string | null }[];
  /** Shared quick logs as dates only: per client, how many days and the latest. Never how a day went. */
  quickLogs: { client_id: string; days_logged: number; last_logged_on: string | null }[];
  /** Days the client used the app: per client, how many and the latest. */
  activity: { client_id: string; active_days: number; last_active_on: string | null }[];
}

const groupBy = <T extends { client_id: string }>(rows: T[]): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.client_id, [...(m.get(r.client_id) ?? []), r]);
  return m;
};

/** Pure: the rows read for a batch in, one RiskInput per client out. The same code serves one client or ten. */
export function buildRiskInputs(clients: RiskClient[], rows: RiskRows, today: YMD, timeZone: string): Map<string, RiskInput> {
  const by = {
    checkIns: groupBy(rows.checkIns),
    totals: groupBy(rows.totals),
    logs: groupBy(rows.logs),
    targets: groupBy(rows.targets),
    programs: groupBy(rows.programs),
    sessions: groupBy(rows.sessions),
    weights: groupBy(rows.weights),
    messages: groupBy(rows.clientMessages),
    texts: groupBy(rows.messageTexts),
    answers: groupBy(rows.answerTexts),
    quickLogs: new Map(rows.quickLogs.map((r) => [r.client_id, r])),
    activity: new Map(rows.activity.map((r) => [r.client_id, r])),
  };
  const from = addDays(today, -FOOD_LOOKBACK_DAYS);
  const out = new Map<string, RiskInput>();

  for (const client of clients) {
    const targetRows = (by.targets.get(client.id) ?? []).map(rowToTarget);
    const weekdays = by.programs.get(client.id)?.[0]?.schedule_weekdays ?? [];
    const availableTypes = [...new Set(targetRows.map((r) => r.dayType))];
    const trained = new Set((by.sessions.get(client.id) ?? []).map((x) => x.performed_on));
    const logByDate = new Map((by.logs.get(client.id) ?? []).map((l) => [l.log_date, l]));
    const totalsByDate = new Map((by.totals.get(client.id) ?? []).map((t) => [t.log_date, t]));

    const foodDays: RiskInput["foodDays"] = [];
    for (let date = from; date <= addDays(today, -1); date = addDays(date, 1)) {
      const t = totalsByDate.get(date);
      const total = { kcal: Number(t?.kcal ?? 0), proteinG: Number(t?.protein_g ?? 0), carbsG: Number(t?.carbs_g ?? 0), fatG: Number(t?.fat_g ?? 0), fibreG: null, sugarG: null, sodiumMg: null };
      const logged = isLoggedDay({ entryCount: t?.entry_count ?? 0, total });
      const dayType = resolveDayType({ override: logByDate.get(date)?.day_type_override ?? null, scheduledWeekdays: weekdays, date, hasSession: trained.has(date), availableTypes: availableTypes.length ? availableTypes : ["training", "rest"] });
      const targets = targetsFor(targetRows, dayType, date);
      foodDays.push({ date, logged, adherence: targets && logged ? dayAdherence(total, targets).score : null });
    }

    const latest = (by.messages.get(client.id) ?? []).reduce<string | null>((max, m) => (max === null || m.created_at > max ? m.created_at : max), null);
    out.set(client.id, {
      today,
      clientSince: client.start_date,
      goalType: client.goal_type,
      checkIns: (by.checkIns.get(client.id) ?? []).map((c) => ({ dueOn: c.due_on, state: c.state })),
      foodDays,
      weights: (by.weights.get(client.id) ?? []).map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) })),
      lastClientMessageOn: latest ? localDate(latest, timeZone) : null,
      recentClientTexts: [...(by.texts.get(client.id) ?? []).map((m) => m.body), ...(by.answers.get(client.id) ?? []).map((a) => a.value_text ?? "")].filter((t) => t.trim() !== ""),
      quickLogs: { lastOn: by.quickLogs.get(client.id)?.last_logged_on ?? null, days: by.quickLogs.get(client.id)?.days_logged ?? 0 },
      appUse: { lastActiveOn: by.activity.get(client.id)?.last_active_on ?? null, activeDays: by.activity.get(client.id)?.active_days ?? 0 },
    });
  }
  return out;
}

const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw r.error;
  return (r.data ?? []) as T;
};

/**
 * Who is asking. A coach's own session reads shared quick logs through `quick_log_activity` (a reviewed function that returns
 * counts and dates only, and only for the caller's own clients). The daily job runs as the service role, which that function
 * does not recognise (a definer function can't tell), so it reads the same two columns, shared logs only, directly.
 */
export interface RiskLoadOptions {
  /** True only for the job's service client. */
  serviceRole?: boolean;
}

/** Twelve requests for up to RISK_BATCH_SIZE clients, instead of about a dozen requests for EACH client. */
async function loadRiskRows(db: Db, ids: string[], today: YMD, timeZone: string, opts: RiskLoadOptions): Promise<RiskRows> {
  const foodFrom = addDays(today, -FOOD_LOOKBACK_DAYS);
  const foodTo = addDays(today, -1);
  const textsFrom = `${addDays(today, -RISK_CONFIG.sentiment.windowDays)}T00:00:00Z`;
  const quickFrom = addDays(today, -RISK_CONFIG.quickLogs.lookbackDays);
  const [checkIns, totals, logs, targets, programs, sessions, weights, clientMessages, messageTexts, answerTexts, quickLogs, activity] = await Promise.all([
    db.from("check_ins").select("client_id, due_on, state").in("client_id", ids).gte("due_on", addDays(today, -RISK_CONFIG.checkIns.lookbackDays)).limit(1000),
    db.rpc("nutrition_day_totals", { p_client_ids: ids, p_from: foodFrom, p_to: foodTo }),
    db.from("daily_logs").select("client_id, log_date, day_type_override").in("client_id", ids).gte("log_date", foodFrom).lte("log_date", foodTo).limit(1000),
    db.from("nutrition_targets").select("*").in("client_id", ids).order("effective_from", { ascending: false }).limit(1000),
    db.from("programs").select("client_id, schedule_weekdays").in("client_id", ids).eq("status", "active").limit(1000),
    db.from("workout_sessions").select("client_id, performed_on").in("client_id", ids).not("completed_at", "is", null).gte("performed_on", foodFrom).lte("performed_on", foodTo).limit(1000),
    db.from("body_metrics").select("client_id, measured_on, weight_kg").in("client_id", ids).not("weight_kg", "is", null).gte("measured_on", addDays(today, -56)).order("measured_on").limit(1000),
    db.from("messages").select("client_id, created_at").in("client_id", ids).eq("sender_role", "client").gte("created_at", `${addDays(today, -LAST_MESSAGE_LOOKBACK_DAYS)}T00:00:00Z`).order("created_at", { ascending: false }).limit(1000),
    db.from("messages").select("client_id, body").in("client_id", ids).eq("sender_role", "client").gte("created_at", textsFrom).order("created_at", { ascending: false }).limit(1000),
    db.from("check_in_answers").select("client_id, value_text").in("client_id", ids).eq("question_type", "text").gte("created_at", textsFrom).order("created_at", { ascending: false }).limit(1000),
    opts.serviceRole
      ? // Dates of SHARED logs only: no state, reason or note column is read, and a private log is filtered out.
        db.from("quick_logs").select("client_id, log_date").in("client_id", ids).eq("visibility", "coach").gte("log_date", quickFrom).limit(1000)
      : db.rpc("quick_log_activity", { p_client_ids: ids, p_from: quickFrom }),
    db.rpc("client_activity", { p_client_ids: ids, p_from: addDays(today, -RISK_CONFIG.appUse.lookbackDays), p_tz: timeZone }),
  ]);
  if (totals.error) throw totals.error;
  if (quickLogs.error) throw quickLogs.error;
  if (activity.error) throw activity.error;
  return {
    checkIns: must(checkIns) as RiskRows["checkIns"],
    totals: (totals.data ?? []) as unknown as TotalsRow[],
    logs: must(logs) as RiskRows["logs"],
    targets: must(targets) as RiskRows["targets"],
    programs: must(programs) as RiskRows["programs"],
    sessions: must(sessions) as RiskRows["sessions"],
    weights: must(weights) as RiskRows["weights"],
    clientMessages: must(clientMessages) as RiskRows["clientMessages"],
    messageTexts: must(messageTexts) as RiskRows["messageTexts"],
    answerTexts: must(answerTexts) as RiskRows["answerTexts"],
    quickLogs: opts.serviceRole ? sharedLogDays(must(quickLogs) as { client_id: string; log_date: string }[]) : ((quickLogs.data ?? []) as unknown as RiskRows["quickLogs"]),
    activity: (activity.data ?? []) as unknown as RiskRows["activity"],
  };
}

/** The service-role path's version of what `quick_log_activity` returns: days logged and the latest, per client. */
export function sharedLogDays(rows: { client_id: string; log_date: string }[]): RiskRows["quickLogs"] {
  const by = new Map<string, Set<string>>();
  for (const r of rows) by.set(r.client_id, (by.get(r.client_id) ?? new Set()).add(r.log_date));
  return [...by].map(([client_id, days]) => ({ client_id, days_logged: days.size, last_logged_on: [...days].sort().pop() ?? null }));
}

/** Reads what the risk engine needs for a batch of clients. Works with the coach's session or the job's service client. */
export async function loadRiskInputs(db: Db, clients: RiskClient[], today: YMD, timeZone: string, opts: RiskLoadOptions = {}): Promise<Map<string, RiskInput>> {
  if (clients.length === 0) return new Map();
  return buildRiskInputs(clients, await loadRiskRows(db, clients.map((c) => c.id), today, timeZone, opts), today, timeZone);
}

/** One client. Goes through the batch code, so it cannot drift from what a roster is scored with. */
export async function loadRiskInput(db: Db, client: RiskClient, today: YMD, timeZone: string): Promise<RiskInput> {
  return (await loadRiskInputs(db, [client], today, timeZone)).get(client.id) as RiskInput;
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
  return (await scoreMany(db, [{ coachId, client }], today, timeZone))[0];
}

/**
 * Scores and stores a roster: batches of RISK_BATCH_SIZE clients (a few requests each), up to RISK_BATCH_CONCURRENCY at once.
 * A batch that fails is skipped rather than losing the others; the caller sees only the scores that were saved.
 */
export const RISK_BATCH_CONCURRENCY = 3;
export async function scoreMany(db: Db, items: { coachId: string; client: RiskClient }[], today: YMD, timeZone: string, opts: RiskLoadOptions = {}): Promise<StoredRisk[]> {
  const batches: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += RISK_BATCH_SIZE) batches.push(items.slice(i, i + RISK_BATCH_SIZE));
  const saved: StoredRisk[] = [];
  const runBatch = async (batch: typeof items) => {
    const inputs = await loadRiskInputs(db, batch.map((b) => b.client), today, timeZone, opts);
    const scored = batch.map(({ coachId, client }) => ({ coachId, client, result: scoreClient(inputs.get(client.id) as RiskInput) }));
    const { error } = await db.from("risk_scores").upsert(
      scored.map(({ coachId, client, result }) => ({ client_id: client.id, coach_id: coachId, scored_on: today, score: result.score, level: result.level, signals: toJson(result.signals), reason: result.reason, config_version: result.configVersion })),
      { onConflict: "client_id,scored_on" },
    );
    if (error) throw error;
    return scored.map(({ client, result }) => ({ clientId: client.id, scoredOn: today, score: result.score, level: result.level, reason: result.reason, signals: result.signals }));
  };
  for (let i = 0; i < batches.length; i += RISK_BATCH_CONCURRENCY) {
    const results = await Promise.allSettled(batches.slice(i, i + RISK_BATCH_CONCURRENCY).map(runBatch));
    for (const r of results) {
      if (r.status === "fulfilled") saved.push(...r.value);
      else log.error("risk.batch_failed", { code: (r.reason as { code?: string })?.code ?? "unknown" });
    }
  }
  return saved;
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
  for (const s of await scoreMany(db, missing.map((client) => ({ coachId, client })), today, timeZone)) out.set(s.clientId, s);
  return out;
}

export function parseSignals(json: unknown): RiskResult["signals"] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((s) => {
    const o = s as { id?: unknown; points?: unknown; detail?: unknown };
    return typeof o.id === "string" && typeof o.points === "number" && typeof o.detail === "string" ? [{ id: o.id as RiskResult["signals"][number]["id"], points: o.points, detail: o.detail }] : [];
  });
}
