import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/types";
import { addDays, weekStart, type YMD } from "@/lib/format/au";
import { log } from "@/lib/logger";
import { awardMilestones } from "@/lib/milestones/award";
import { assembleHub, type HeadlineMetric, type HubComputed, type HubRaw } from "@/lib/stats/assemble";
import { foodWeeksFrom, type DayTotalsRow } from "@/lib/stats/food-weeks";
import { mergePrMilestones, type Merged } from "@/lib/stats/merge-prs";
import type { RangeKey } from "@/lib/stats/snapshot";
import type { PrType } from "@/lib/training/pr";
import { getHabits } from "./habits";
import { loadTargetRows } from "./nutrition";
import { getProgress, type ProgressData } from "./progress";

type Db = SupabaseClient<Database>;

export const DEFAULT_HEADLINE: HeadlineMetric[] = ["strength", "consistency", "body"];
const KNOWN: HeadlineMetric[] = ["strength", "consistency", "body", "nutrition", "habits"];

export interface HubData extends HubComputed {
  viewer: "client" | "coach";
  clientId: string;
  firstName: string;
  coachName: string;
  startDate: YMD;
  today: YMD;
  prefs: { mainGoal: string | null; headline: HeadlineMetric[]; chosenBy: "coach" | "client"; isSet: boolean };
  range: RangeKey;
  customFrom: YMD | null;
  /** The Then-vs-Now photo pair with short-lived signed URLs (private bucket). */
  photoPair: { pose: string; then: { takenOn: YMD; url: string | null }; now: { takenOn: YMD; url: string | null } } | null;
  progress: ProgressData;
  note: { body: string; createdAt: string } | null;
  /** Milestones the client hasn't seen, from the last two weeks; several records on one lift are one entry with all their keys. */
  unseen: Merged<{ id: string | null; key: string; title: string; detail: string; achievedOn: YMD }>[];
  habits: Awaited<ReturnType<typeof getHabits>>;
  /** Released recaps by the day they cover, so the journey can link to them. */
  recaps: { id: string; dayNumber: number }[];
}

const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw r.error;
  return r.data as T;
};

export async function getHub(
  db: Db,
  p: { clientId: string; viewer: "client" | "coach"; firstName: string; coachName: string; startDate: YMD; today: YMD; range?: RangeKey; customFrom?: YMD },
): Promise<HubData> {
  const { clientId, today } = p;
  const weeksBack = addDays(weekStart(today), -7 * 11);

  const trainingQ = db.rpc("hub_training", { p_client_id: clientId, p_since: p.startDate });
  const recordsQ = db.from("personal_records").select("exercise_id, type, value, achieved_on, is_baseline").eq("client_id", clientId).order("achieved_on", { ascending: false }).limit(1000);
  // Every database call is a full round trip. The exercise names follow from those two reads, so they are fetched the moment those
  // are in, while the rest (the photos have to be signed after they are listed) is still loading.
  const namesQ = Promise.all([trainingQ, recordsQ]).then(async ([t, r]) => {
    const lifts = (must(t) ?? { sessions: [], lifts: [] }) as HubRaw["training"];
    const ids = [...new Set([...lifts.lifts.map((l) => l.exercise_id), ...(must(r) ?? []).map((x) => x.exercise_id)])];
    const found = new Map<string, string>();
    if (ids.length > 0) for (const e of must(await db.from("exercises").select("id, name").in("id", ids).limit(500)) ?? []) found.set(e.id, e.name);
    return found;
  });

  const [prefs, program, training, records, progress, checkIns, firstMeal, totals, targetRows, habits, existing, note, recaps, names] = await Promise.all([
    db.from("hub_preferences").select("main_goal, headline_metrics, chosen_by").eq("client_id", clientId).maybeSingle(),
    db.from("programs").select("schedule_weekdays, start_date").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    trainingQ,
    recordsQ,
    getProgress(db, clientId),
    db.from("check_ins").select("submitted_at").eq("client_id", clientId).eq("state", "submitted").not("submitted_at", "is", null).limit(500),
    db.from("food_log_entries").select("log_date").eq("client_id", clientId).order("log_date").limit(1).maybeSingle(),
    db.rpc("nutrition_day_totals", { p_client_ids: [clientId], p_from: weeksBack, p_to: today }),
    loadTargetRows(db, clientId),
    getHabits(db, clientId, today),
    db.from("milestones").select("id, key, title, detail, achieved_on, seen_at").eq("client_id", clientId).limit(1000),
    db.from("hub_notes").select("body, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("recaps").select("id, day_number").eq("client_id", clientId).eq("status", "released").order("day_number").limit(60),
    namesQ,
  ]);

  const trainingData = (must(training) ?? { sessions: [], lifts: [] }) as HubRaw["training"];
  const recordRows = must(records) ?? [];

  const prefRow = must(prefs);
  const headline = ((prefRow?.headline_metrics ?? DEFAULT_HEADLINE) as string[]).filter((m): m is HeadlineMetric => (KNOWN as string[]).includes(m)).slice(0, 3);
  const programRow = must(program);
  const sessionDates = trainingData.sessions.map((s) => s.date);
  const foodWeeks = foodWeeksFrom({
    totals: ((must(totals) ?? []) as unknown as DayTotalsRow[]),
    targetRows,
    programWeekdays: programRow?.schedule_weekdays ?? [],
    sessionDates,
    today,
    weeks: 12,
  });

  const existingRows = must(existing) ?? [];
  const bestHabit = habits.reduce<{ name: string; daysMet: number } | null>((best, h) => (h.active && (best === null || h.daysMet > best.daysMet) ? { name: h.name, daysMet: h.daysMet } : best), null);

  const raw: HubRaw = {
    today,
    startDate: p.startDate,
    program: programRow ? { plannedPerWeek: programRow.schedule_weekdays.length, startDate: programRow.start_date ?? p.startDate } : null,
    training: trainingData,
    exerciseNames: names,
    records: recordRows.map((r) => ({ exerciseId: r.exercise_id, type: r.type as PrType, value: Number(r.value), achievedOn: r.achieved_on, isBaseline: r.is_baseline })),
    weights: progress.rows.filter((r) => r.weight_kg != null).map((r) => ({ date: r.measured_on, weightKg: Number(r.weight_kg) })),
    bodySeries: progress.rows.filter((r) => r.waist_cm != null).map((r) => ({ date: r.measured_on, value: Number(r.waist_cm) })),
    photos: progress.photos.map((ph) => ({ id: ph.id, takenOn: ph.takenOn, pose: ph.pose })),
    checkInDates: (must(checkIns) ?? []).map((c) => (c.submitted_at as string).slice(0, 10)),
    firstMealOn: must(firstMeal)?.log_date ?? null,
    foodWeeks,
    bestHabit,
    existingMilestoneKeys: new Set(existingRows.map((m) => m.key)),
    headline,
    range: p.range ?? "since_start",
    customFrom: p.customFrom,
  };
  const computed = assembleHub(raw);

  // Record anything new. Failing to is not worth failing the page for: it will be found again next time.
  if (computed.fresh.length > 0) {
    try {
      await awardMilestones(clientId, computed.fresh);
    } catch (e) {
      log.error("milestones.award_failed", { code: (e as { code?: string })?.code ?? "unknown" });
    }
  }

  const cutoff = addDays(today, -14);
  const unseen = mergePrMilestones([
    ...existingRows.filter((m) => m.seen_at === null && m.achieved_on >= cutoff).map((m) => ({ id: m.id as string | null, key: m.key, title: m.title, detail: m.detail, achievedOn: m.achieved_on })),
    ...computed.fresh.filter((m) => m.achievedOn >= cutoff).map((m) => ({ id: null, key: m.key, title: m.title, detail: m.detail, achievedOn: m.achievedOn })),
  ].sort((a, b) => (a.achievedOn < b.achievedOn ? 1 : -1)));

  const urlOf = (id: string) => progress.photos.find((ph) => ph.id === id)?.url ?? null;
  const pair = computed.thenNow.photos;

  return {
    ...computed,
    viewer: p.viewer,
    clientId,
    firstName: p.firstName,
    coachName: p.coachName,
    startDate: p.startDate,
    today,
    prefs: { mainGoal: prefRow?.main_goal ?? null, headline: headline.length ? headline : DEFAULT_HEADLINE, chosenBy: (prefRow?.chosen_by as "coach" | "client") ?? "coach", isSet: prefRow !== null },
    range: p.range ?? "since_start",
    customFrom: p.customFrom ?? null,
    photoPair: pair ? { pose: pair.pose, then: { takenOn: pair.then.takenOn, url: urlOf(pair.then.id) }, now: { takenOn: pair.now.takenOn, url: urlOf(pair.now.id) } } : null,
    progress,
    note: must(note) ? { body: must(note)!.body, createdAt: must(note)!.created_at } : null,
    unseen,
    habits,
    recaps: (must(recaps) ?? []).map((r) => ({ id: r.id, dayNumber: r.day_number })),
  };
}


/**
 * The hub's raw inputs without the page-only extras (no photos, charts or habits): what the daily job needs to find
 * milestones and to work out a recap. `withBody` adds the weigh-ins and the count of photo days.
 */
export async function loadJobRaw(db: Db, p: { clientId: string; startDate: YMD; today: YMD; range?: HubRaw["range"]; customFrom?: YMD; withBody?: boolean }): Promise<HubRaw> {
  const { clientId, today } = p;
  const [program, training, records, checkIns, firstMeal, existing, weights, photos] = await Promise.all([
    db.from("programs").select("schedule_weekdays, start_date").eq("client_id", clientId).eq("status", "active").maybeSingle(),
    db.rpc("hub_training", { p_client_id: clientId, p_since: p.startDate }),
    db.from("personal_records").select("exercise_id, type, value, achieved_on, is_baseline").eq("client_id", clientId).limit(1000),
    db.from("check_ins").select("submitted_at").eq("client_id", clientId).eq("state", "submitted").not("submitted_at", "is", null).limit(500),
    db.from("food_log_entries").select("log_date").eq("client_id", clientId).order("log_date").limit(1).maybeSingle(),
    db.from("milestones").select("key").eq("client_id", clientId).limit(1000),
    p.withBody ? db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", clientId).not("weight_kg", "is", null).order("measured_on").limit(800) : Promise.resolve({ data: [], error: null }),
    p.withBody ? db.from("progress_photos").select("id, taken_on, pose").eq("client_id", clientId).order("taken_on").limit(120) : Promise.resolve({ data: [], error: null }),
  ]);
  const trainingData = (must(training) ?? { sessions: [], lifts: [] }) as HubRaw["training"];
  const recordRows = must(records) ?? [];
  const ids = [...new Set([...recordRows.map((r) => r.exercise_id), ...trainingData.lifts.map((l) => l.exercise_id)])];
  const names = new Map<string, string>();
  if (ids.length > 0) for (const e of must(await db.from("exercises").select("id, name").in("id", ids).limit(500)) ?? []) names.set(e.id, e.name);
  const programRow = must(program);
  return {
    today,
    startDate: p.startDate,
    program: programRow ? { plannedPerWeek: programRow.schedule_weekdays.length, startDate: programRow.start_date ?? p.startDate } : null,
    training: trainingData,
    exerciseNames: names,
    records: recordRows.map((r) => ({ exerciseId: r.exercise_id, type: r.type as PrType, value: Number(r.value), achievedOn: r.achieved_on, isBaseline: r.is_baseline })),
    weights: (must(weights) ?? []).map((w) => ({ date: w.measured_on, weightKg: Number(w.weight_kg) })),
    bodySeries: [],
    photos: (must(photos) ?? []).map((ph) => ({ id: ph.id, takenOn: ph.taken_on, pose: ph.pose })),
    checkInDates: (must(checkIns) ?? []).map((c) => (c.submitted_at as string).slice(0, 10)),
    firstMealOn: must(firstMeal)?.log_date ?? null,
    foodWeeks: [],
    bestHabit: null,
    existingMilestoneKeys: new Set((must(existing) ?? []).map((m) => m.key)),
    headline: DEFAULT_HEADLINE,
    range: p.range ?? "since_start",
    customFrom: p.customFrom,
  };
}

/**
 * Finds and records a client's milestones without building the whole hub (no photos, no charts). The daily job runs this for
 * everyone, so "milestones to celebrate" is right even for clients who never open their page.
 */
export async function refreshMilestones(db: Db, p: { clientId: string; startDate: YMD; today: YMD }): Promise<number> {
  const { fresh } = assembleHub(await loadJobRaw(db, p));
  return awardMilestones(p.clientId, fresh);
}
