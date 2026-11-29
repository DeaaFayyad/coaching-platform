import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { aiAvailability } from "@/lib/ai/runtime";
import { themesAcross, type Theme } from "@/lib/ai/themes";
import { addDays, daysBetween, type YMD } from "@/lib/format/au";
import { RISK_CONFIG } from "@/lib/risk/config";
import { earlyGaps, NUDGE_FROM_DAY, NUDGE_UNTIL_DAY } from "@/lib/stats/early-journey";
import { SAFETY_CATEGORIES, type SafetyCategory } from "@/lib/safety/screen";
import type { MilestoneKind } from "@/lib/stats/milestones";
import { mergePrMilestones } from "@/lib/stats/merge-prs";
import type { RecapView } from "@/lib/recaps/view";
import { groupMissed, type MissedGroup } from "@/lib/checkins/missed";
import { groupToReview, type ReviewGroup } from "@/lib/checkins/review-groups";
import { inboxCounts, listInbox, type InboxCounts } from "./checkins";
import { THEME_DAYS } from "./messages";
import { loadFlagContext, type FlagContext, type FlagSource, type FlagVia } from "./flag-context";
import { listDraftRecaps } from "./recaps-read";
import { ensureRiskScores, type StoredRisk } from "./risk";

type Db = SupabaseClient<Database>;

export interface AtRiskClient extends StoredRisk {
  name: string;
  unreadMessages: number;
  /** One AI sentence putting the rule-based signals into words, when one has been written. */
  aiReason: string | null;
  /** What they have mentioned in their own recent messages. */
  themes: Theme[];
}

export interface FlagRow {
  id: string;
  clientId: string;
  clientName: string;
  category: SafetyCategory;
  sourceType: FlagSource;
  sourceId: string;
  createdAt: string;
  via: FlagVia;
  matched: string | null;
  context: FlagContext;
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
  /** Every milestone this row stands for (several records on one lift are one row), and how many. */
  keys: string[];
  count: number;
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
  toReview: ReviewGroup[];
  /** One entry per client, whatever number of check-ins they missed. */
  missedCheckIns: MissedGroup[];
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
  // Every database call is a full round trip, so the calls wait on as little as they can: what does not need the client list starts
  // at once, next to it, and each step that does need an earlier result starts the moment that result is in. The longest chain is
  // the client list, then the risk scores, then the AI sentences and recent words for the few clients at the top.
  const [people, rest] = await Promise.all([
    (async () => {
      const { data: clientRows, error } = await db
        .from("clients")
        .select("id, full_name, status, start_date, goal_type, profile_id, client_private(renewal_date)")
        .neq("status", "archived")
        .limit(1000);
      if (error) throw error;
      const joined = clientRows.filter((c) => c.profile_id !== null && c.status === "active");
      const nameOf = new Map(clientRows.map((c) => [c.id, c.full_name]));

      // "New clients to nudge" is about the first month only: someone on day 60 who hasn't done something is a different question.
      const firstMonth = joined.filter((c) => daysBetween(c.start_date, today) >= NUDGE_FROM_DAY && daysBetween(c.start_date, today) <= NUDGE_UNTIL_DAY);
      const firstMonthIds = firstMonth.map((c) => c.id);
      const [risk, recentFood, earlySessions, earlyFood, earlyCheckIns] = await Promise.all([
        ensureRiskScores(db, coachId, joined, today, timeZone),
        // One row per client per day, not one per entry: a whole roster's food entries run past the API's 1,000-row limit.
        joined.length > 0 ? db.rpc("nutrition_day_totals", { p_client_ids: joined.map((c) => c.id), p_from: addDays(today, -14), p_to: today }) : Promise.resolve({ data: [], error: null }),
        // What actually happened, not stored milestone rows: those only exist once something has looked at the client.
        firstMonthIds.length > 0 ? db.from("workout_sessions").select("client_id").in("client_id", firstMonthIds).not("completed_at", "is", null).limit(2000) : Promise.resolve({ data: [], error: null }),
        firstMonthIds.length > 0 ? db.rpc("nutrition_day_totals", { p_client_ids: firstMonthIds, p_from: addDays(today, -NUDGE_UNTIL_DAY), p_to: today }) : Promise.resolve({ data: [], error: null }),
        firstMonthIds.length > 0 ? db.from("check_ins").select("client_id").in("client_id", firstMonthIds).eq("state", "submitted").limit(500) : Promise.resolve({ data: [], error: null }),
      ]);
      if (earlySessions.error) throw earlySessions.error;
      if (earlyFood.error) throw earlyFood.error;
      if (earlyCheckIns.error) throw earlyCheckIns.error;
      if (recentFood.error) throw recentFood.error;

      const needingALook = [...risk.values()].filter((r) => r.score >= RISK_CONFIG.levels.medium && nameOf.has(r.clientId)).sort((a, b) => b.score - a.score);
      const top = needingALook.slice(0, 8);
      const [insights, said] = await Promise.all([
        // AI sentences already written for these scores (never generated on page load, so viewing Today costs nothing).
        top.length > 0 ? db.from("ai_insights").select("subject_key, content").eq("kind", "risk_reason").in("subject_key", top.map((r) => `risk:${r.clientId}:${r.scoredOn}`)).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null }),
        // Their own words from the last fortnight, read as the coach, only to label what was mentioned ("Injury or pain", "Sleep").
        top.length > 0 ? db.from("messages").select("client_id, body").eq("sender_role", "client").in("client_id", top.map((r) => r.clientId)).gte("created_at", new Date(Date.now() - THEME_DAYS * 86_400_000).toISOString()).limit(500) : Promise.resolve({ data: [], error: null }),
      ]);
      if (insights.error) throw insights.error;
      if (said.error) throw said.error;
      return { clientRows, joined, nameOf, firstMonth, risk, recentFood, earlySessions, earlyFood, earlyCheckIns, needingALook, top, insights: insights.data, said: said.data };
    })(),
    Promise.all([
      inboxCounts(db, today),
      // One read; the "to review" and "missed" lists are filtered from it.
      listInbox(db, "all", today),
      (async () => {
        const flags = await db.from("attention_flags").select("id, client_id, category, source_type, source_id, created_at, via, matched, ai_reason, ai_excerpt").eq("status", "open").order("created_at", { ascending: false }).limit(50);
        if (flags.error) throw flags.error;
        // What the coach sees under each flag is read as soon as the flags are in, while the rest of the page is still loading.
        const context = await loadFlagContext(
          db,
          flags.data.map((f) => ({ id: f.id, clientId: f.client_id, sourceType: f.source_type as FlagSource, sourceId: f.source_id, matched: f.matched, via: f.via as FlagVia, aiReason: f.ai_reason, aiExcerpt: f.ai_excerpt })),
        );
        return { rows: flags.data, context };
      })(),
      db.from("messages").select("client_id").eq("sender_role", "client").is("read_at", null).limit(5000),
      aiAvailability(db, coachId),
      db.from("weekly_digests").select("id", { count: "exact", head: true }).eq("status", "draft"),
      db.from("milestones").select("client_id, key, kind, title, detail, achieved_on").is("celebrated_at", null).gte("achieved_on", addDays(today, -7)).order("achieved_on", { ascending: false }).limit(100),
      listDraftRecaps(db, 10),
    ]),
  ]);
  const { clientRows, joined, nameOf, firstMonth, recentFood, earlySessions, earlyFood, earlyCheckIns, needingALook, top } = people;
  const [counts, inbox, flags, unreadRows, aiState, drafts, mileRows, recapsDue] = rest;
  if (mileRows.error) throw mileRows.error;
  if (drafts.error) throw drafts.error;
  if (unreadRows.error) throw unreadRows.error;
  const toReview = inbox.filter((i) => i.state === "submitted" && i.reviewStatus === "new");
  const missed = inbox.filter((i) => i.state === "missed");

  const unreadBy = new Map<string, number>();
  for (const m of unreadRows.data) unreadBy.set(m.client_id, (unreadBy.get(m.client_id) ?? 0) + 1);

  const aiReasons = new Map<string, string>();
  for (const row of people.insights) {
    const reason = (row.content as { reason?: unknown } | null)?.reason;
    if (typeof reason === "string" && !aiReasons.has(row.subject_key)) aiReasons.set(row.subject_key, reason);
  }
  const themeTexts = new Map<string, string[]>();
  for (const m of people.said) if (m.body) themeTexts.set(m.client_id, [...(themeTexts.get(m.client_id) ?? []), m.body]);
  const atRisk: AtRiskClient[] = top.map((r) => ({ ...r, name: nameOf.get(r.clientId) ?? "Client", unreadMessages: unreadBy.get(r.clientId) ?? 0, aiReason: aiState.ok ? (aiReasons.get(`risk:${r.clientId}:${r.scoredOn}`) ?? null) : null, themes: themesAcross(themeTexts.get(r.clientId) ?? []) }));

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
  const celebrate: CelebrateItem[] = mergePrMilestones(
    (mileRows.data ?? [])
      .filter((m) => nameOf.has(m.client_id))
      .map((m) => ({ clientId: m.client_id, name: nameOf.get(m.client_id) ?? "Client", key: m.key, kind: m.kind as MilestoneKind, title: m.title, detail: m.detail, achievedOn: m.achieved_on })),
    (m) => m.clientId,
  )
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.achievedOn < b.achievedOn ? 1 : -1))
    .slice(0, 8);

  const hasWorkout = new Set((earlySessions.data ?? []).map((r) => r.client_id));
  const hasCheckIn = new Set((earlyCheckIns.data ?? []).map((r) => r.client_id));
  const hasMeal = new Set(((earlyFood.data ?? []) as unknown as { client_id: string; entry_count: number | string }[]).filter((r) => Number(r.entry_count) > 0).map((r) => r.client_id));
  const earlyJourney: EarlyJourneyItem[] = firstMonth
    .map((c) => {
      const day = daysBetween(c.start_date, today);
      return { clientId: c.id, name: c.full_name, daysIn: day, missing: earlyGaps({ daysIn: day, hasWorkout: hasWorkout.has(c.id), hasMeal: hasMeal.has(c.id), hasCheckIn: hasCheckIn.has(c.id) }) };
    })
    .filter((c) => c.missing.length > 0)
    .sort((a, b) => b.missing.length - a.missing.length || a.daysIn - b.daysIn)
    .slice(0, 6);

  const rank = (c: string) => SAFETY_CATEGORIES.indexOf(c as SafetyCategory);
  return {
    counts,
    attention: flags.rows
      .map((f): FlagRow => ({ id: f.id, clientId: f.client_id, clientName: nameOf.get(f.client_id) ?? "Client", category: f.category as SafetyCategory, sourceType: f.source_type as FlagSource, sourceId: f.source_id, createdAt: f.created_at, via: f.via as FlagVia, matched: f.matched, context: flags.context.get(f.id) as FlagContext }))
      .sort((a, b) => rank(a.category) - rank(b.category)),
    atRisk,
    riskCoverage: {
      onTrack: Math.max(0, joined.length - needingALook.length),
      notJoined: clientRows.filter((c) => c.profile_id === null && c.status === "active").length,
      notShown: needingALook.length - top.length,
    },
    toReview: groupToReview(toReview).slice(0, 6),
    missedCheckIns: groupMissed(missed).slice(0, 5),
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

