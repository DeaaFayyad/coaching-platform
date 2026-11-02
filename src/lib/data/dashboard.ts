import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { aiAvailability } from "@/lib/ai/runtime";
import { addDays, daysBetween, type YMD } from "@/lib/format/au";
import { RISK_CONFIG } from "@/lib/risk/config";
import { SAFETY_CATEGORIES, type SafetyCategory } from "@/lib/safety/screen";
import type { MilestoneKind } from "@/lib/stats/milestones";
import type { RecapView } from "@/lib/recaps/view";
import { inboxCounts, listInbox, type InboxCounts, type InboxItem } from "./checkins";
import { listDraftRecaps } from "./recaps-read";
import { ensureRiskScores, type StoredRisk } from "./risk";

type Db = SupabaseClient<Database>;

export interface AtRiskClient extends StoredRisk {
  name: string;
  unreadMessages: number;
  /** One AI sentence putting the rule-based signals into words, when one has been written. */
  aiReason: string | null;
}

export interface FlagRow {
  id: string;
  clientId: string;
  clientName: string;
  category: SafetyCategory;
  sourceType: "check_in" | "message" | "journal" | "quick_log";
  sourceId: string;
  createdAt: string;
}

export interface QuietClient {
  clientId: string;
  name: string;
  /** Whole days since food was last logged; null if never. */
  daysSinceLog: number | null;
}

export interface DateItem {
  clientId: string;
  name: string;
  date: YMD;
  kind: "renewal" | "start";
}

export interface CelebrateItem {
  clientId: string;
  name: string;
  key: string;
  kind: MilestoneKind;
  title: string;
  detail: string;
  achievedOn: YMD;
}

export interface EarlyJourneyItem {
  clientId: string;
  name: string;
  /** Days since they started. */
  daysIn: number;
  /** What would normally have happened by now and hasn't: plain phrases. */
  missing: string[];
}

export interface TodayDashboard {
  counts: InboxCounts;
  attention: FlagRow[];
  atRisk: AtRiskClient[];
  /** Who "Clients to look at" leaves out, so the list can say so instead of silently showing fewer than "active". */
  riskCoverage: { onTrack: number; notJoined: number; notShown: number };
  toReview: InboxItem[];
  missedCheckIns: InboxItem[];
  quiet: QuietClient[];
  unread: { clientId: string; name: string; count: number }[];
  upcoming: DateItem[];
  activeClients: number;
  /** Whether AI may be used (switched on, configured). Drives the "Explain" buttons; never blocks anything. */
  ai: { available: boolean };
  /** Weekly summaries waiting for the coach to review. */
  digestDrafts: number;
  /** Recent milestones the coach hasn't acknowledged yet. */
  celebrate: CelebrateItem[];
  /** Clients in their first 90 days who haven't done something that usually happens by now. */
  earlyJourney: EarlyJourneyItem[];
  /** Recap drafts waiting for the coach to word, release or discard. Nothing reaches a client until they release it. */
  recapsDue: (RecapView & { clientName: string })[];
}

/** How long without food logged before a client appears under "not logging". */
const QUIET_DAYS = 2;

export async function getTodayDashboard(db: Db, coachId: string, today: YMD, timeZone: string): Promise<TodayDashboard> {
  const { data: clientRows, error } = await db
    .from("clients")
    .select("id, full_name, status, start_date, goal_type, profile_id, client_private(renewal_date)")
    .neq("status", "archived")
    .limit(1000);
  if (error) throw error;
  const joined = clientRows.filter((c) => c.profile_id !== null && c.status === "active");
  const nameOf = new Map(clientRows.map((c) => [c.id, c.full_name]));

  const firstNinety = joined.filter((c) => daysBetween(c.start_date, today) >= 3 && daysBetween(c.start_date, today) <= 90);
  const [risk, counts, inbox, flags, unreadRows, recentFood, aiState, drafts, mileRows, earlyRows, recapsDue] = await Promise.all([
    ensureRiskScores(db, coachId, joined, today, timeZone),
    inboxCounts(db, today),
    // One read; the "to review" and "missed" lists are filtered from it.
    listInbox(db, "all", today),
    db.from("attention_flags").select("id, client_id, category, source_type, source_id, created_at").eq("status", "open").order("created_at", { ascending: false }).limit(50),
    db.from("messages").select("client_id").eq("sender_role", "client").is("read_at", null).limit(5000),
    // One row per client per day, not one per entry: a whole roster's food entries run past the API's 1,000-row limit.
    joined.length > 0 ? db.rpc("nutrition_day_totals", { p_client_ids: joined.map((c) => c.id), p_from: addDays(today, -14), p_to: today }) : Promise.resolve({ data: [], error: null }),
    aiAvailability(db, coachId),
    db.from("weekly_digests").select("id", { count: "exact", head: true }).eq("status", "draft"),
    db.from("milestones").select("client_id, key, kind, title, detail, achieved_on").is("celebrated_at", null).gte("achieved_on", addDays(today, -7)).order("achieved_on", { ascending: false }).limit(100),
    firstNinety.length > 0 ? db.from("milestones").select("client_id, key").like("key", "early:%").in("client_id", firstNinety.map((c) => c.id)).limit(1000) : Promise.resolve({ data: [], error: null }),
    listDraftRecaps(db, 10),
  ]);
  if (mileRows.error) throw mileRows.error;
  if (earlyRows.error) throw earlyRows.error;
  if (drafts.error) throw drafts.error;
  if (flags.error) throw flags.error;
  if (unreadRows.error) throw unreadRows.error;
  if (recentFood.error) throw recentFood.error;
  const toReview = inbox.filter((i) => i.state === "submitted" && i.reviewStatus === "new");
  const missed = inbox.filter((i) => i.state === "missed");

  const unreadBy = new Map<string, number>();
  for (const m of unreadRows.data) unreadBy.set(m.client_id, (unreadBy.get(m.client_id) ?? 0) + 1);

  const needingALook = [...risk.values()].filter((r) => r.score >= RISK_CONFIG.levels.medium && nameOf.has(r.clientId)).sort((a, b) => b.score - a.score);
  const top = needingALook.slice(0, 8);
  // AI sentences already written for these scores (never generated on page load, so viewing Today costs nothing).
  const aiReasons = new Map<string, string>();
  if (top.length > 0) {
    const { data: insights, error: insightError } = await db.from("ai_insights").select("subject_key, content").eq("kind", "risk_reason").in("subject_key", top.map((r) => `risk:${r.clientId}:${r.scoredOn}`)).order("created_at", { ascending: false }).limit(50);
    if (insightError) throw insightError;
    for (const row of insights) {
      const reason = (row.content as { reason?: unknown } | null)?.reason;
      if (typeof reason === "string" && !aiReasons.has(row.subject_key)) aiReasons.set(row.subject_key, reason);
    }
  }
  const atRisk: AtRiskClient[] = top.map((r) => ({ ...r, name: nameOf.get(r.clientId) ?? "Client", unreadMessages: unreadBy.get(r.clientId) ?? 0, aiReason: aiState.ok ? (aiReasons.get(`risk:${r.clientId}:${r.scoredOn}`) ?? null) : null }));

  // Not logging: joined, active, started at least QUIET_DAYS ago, and no entry in the last QUIET_DAYS full days.
  const lastLog = new Map<string, YMD>();
  for (const e of (recentFood.data ?? []) as unknown as { client_id: string; log_date: string }[]) if ((lastLog.get(e.client_id) ?? "") < e.log_date) lastLog.set(e.client_id, e.log_date);
  const quiet: QuietClient[] = joined
    .filter((c) => daysBetween(c.start_date, today) >= QUIET_DAYS)
    .flatMap((c) => {
      const last = lastLog.get(c.id);
      const since = last ? daysBetween(last, today) : null;
      return since === null || since > QUIET_DAYS ? [{ clientId: c.id, name: c.full_name, daysSinceLog: since }] : [];
    })
    .sort((a, b) => (b.daysSinceLog ?? 99) - (a.daysSinceLog ?? 99))
    .slice(0, 8);

  const upcoming: DateItem[] = clientRows
    .flatMap((c): DateItem[] => {
      const items: DateItem[] = [];
      const renewal = c.client_private?.renewal_date;
      if (renewal && daysBetween(today, renewal) >= 0 && daysBetween(today, renewal) <= 14) items.push({ clientId: c.id, name: c.full_name, date: renewal, kind: "renewal" });
      if (c.status === "active" && daysBetween(today, c.start_date) >= 0 && daysBetween(today, c.start_date) <= 7) items.push({ clientId: c.id, name: c.full_name, date: c.start_date, kind: "start" });
      return items;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const KIND_ORDER: MilestoneKind[] = ["pr", "comeback", "streak", "checkpoint", "sessions", "kg", "checkins", "early"];
  const celebrate: CelebrateItem[] = (mileRows.data ?? [])
    .filter((m) => nameOf.has(m.client_id))
    .map((m) => ({ clientId: m.client_id, name: nameOf.get(m.client_id) ?? "Client", key: m.key, kind: m.kind as MilestoneKind, title: m.title, detail: m.detail, achievedOn: m.achieved_on }))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.achievedOn < b.achievedOn ? 1 : -1))
    .slice(0, 8);

  const haveEarly = new Map<string, Set<string>>();
  for (const r of earlyRows.data ?? []) haveEarly.set(r.client_id, (haveEarly.get(r.client_id) ?? new Set()).add(r.key));
  const earlyJourney: EarlyJourneyItem[] = firstNinety
    .map((c) => {
      const day = daysBetween(c.start_date, today);
      const have = haveEarly.get(c.id) ?? new Set<string>();
      const missing = [
        !have.has("early:first_workout") ? "hasn't logged a workout" : null,
        !have.has("early:first_meal") ? "hasn't logged a meal" : null,
        day >= 8 && !have.has("early:first_checkin") ? "hasn't sent a check-in" : null,
      ].filter((x): x is string => x !== null);
      return { clientId: c.id, name: c.full_name, daysIn: day, missing };
    })
    .filter((c) => c.missing.length > 0)
    .sort((a, b) => b.missing.length - a.missing.length || a.daysIn - b.daysIn)
    .slice(0, 6);

  const rank = (c: string) => SAFETY_CATEGORIES.indexOf(c as SafetyCategory);
  return {
    counts,
    attention: flags.data
      .map((f) => ({ id: f.id, clientId: f.client_id, clientName: nameOf.get(f.client_id) ?? "Client", category: f.category as SafetyCategory, sourceType: f.source_type as FlagRow["sourceType"], sourceId: f.source_id, createdAt: f.created_at }))
      .sort((a, b) => rank(a.category) - rank(b.category)),
    atRisk,
    riskCoverage: {
      onTrack: Math.max(0, joined.length - needingALook.length),
      notJoined: clientRows.filter((c) => c.profile_id === null && c.status === "active").length,
      notShown: needingALook.length - top.length,
    },
    toReview: toReview.slice(0, 6),
    missedCheckIns: missed.slice(0, 5),
    quiet,
    unread: [...unreadBy.entries()].map(([clientId, count]) => ({ clientId, name: nameOf.get(clientId) ?? "Client", count })).sort((a, b) => b.count - a.count).slice(0, 6),
    upcoming,
    activeClients: clientRows.filter((c) => c.status === "active").length,
    ai: { available: aiState.ok },
    recapsDue,
    digestDrafts: drafts.count ?? 0,
    celebrate,
    earlyJourney,
  };
}

