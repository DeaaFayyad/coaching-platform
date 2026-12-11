import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadInboxAi } from "@/lib/ai/features/inbox";
import type { Brief } from "@/lib/ai/schemas";
import type { Database } from "@/lib/db/types";
import { getCheckInDetail, type AnswerView } from "@/lib/data/checkins";
import { getClientOverview } from "@/lib/data/overview";
import { loadWeek } from "@/lib/data/week";
import { addDays, type YMD } from "@/lib/format/au";
import type { DayTotalsRow } from "@/lib/stats/food-weeks";
import { describePr } from "@/lib/training/pr";

type Db = SupabaseClient<Database>;

/** What the coach looks at while recording a review. Every read is the coach's own, so row-level security applies. */
export interface StudioData {
  checkIn: { id: string; dueOn: YMD; formName: string; answers: { label: string; value: string }[] } | null;
  week: { patterns: string[]; worth: string[] } | null;
  weight: { current: number | null; change14: number | null };
  sessions: { done: number; planned: number | null };
  foodDays: { logged: number; of: number };
  records: { exercise: string; text: string; on: YMD }[];
  nutrition: { avgKcal: number; avgProtein: number; days: number } | null;
  /** The brief already written for this check-in, if there is one. Nothing is generated from here. */
  brief: Brief | null;
}

export function answerText(a: AnswerView): string {
  if (a.type === "scale") return a.valueNumber === null ? "–" : `${a.valueNumber} / ${a.max}`;
  if (a.type === "number") return a.valueNumber === null ? "–" : `${a.valueNumber}${a.unit ? ` ${a.unit}` : ""}`;
  if (a.type === "yes_no") return a.valueBool === null ? "–" : a.valueBool ? "Yes" : "No";
  if (a.type === "photo") return a.hasPhoto ? "Photo attached" : "–";
  return a.valueText?.trim() || "–";
}

export async function loadStudio(db: Db, p: { coachId: string; clientId: string; checkinId: string | null; today: YMD; timeZone: string }): Promise<StudioData> {
  const wanted = p.checkinId
    ? p.checkinId
    : (await db.from("check_ins").select("id").eq("client_id", p.clientId).eq("state", "submitted").order("due_on", { ascending: false }).limit(1).maybeSingle()).data?.id;
  const found = wanted ? await getCheckInDetail(db, wanted, { withPhotos: false }) : null;
  const detail = found && found.clientId === p.clientId ? found : null;

  const [overview, week, records, totals, ai] = await Promise.all([
    getClientOverview(db, p.clientId, p.today, p.timeZone),
    loadWeek(db, p.clientId, detail?.dueOn ?? p.today),
    db.from("personal_records").select("exercise_id, type, value, achieved_on").eq("client_id", p.clientId).eq("is_baseline", false).gte("achieved_on", addDays(p.today, -28)).order("achieved_on", { ascending: false }).limit(6),
    db.rpc("nutrition_day_totals", { p_client_ids: [p.clientId], p_from: addDays(p.today, -6), p_to: p.today }),
    detail ? loadInboxAi(db, p.coachId, detail) : null,
  ]);
  if (records.error) throw records.error;
  if (totals.error) throw totals.error;

  const ids = [...new Set((records.data ?? []).map((r) => r.exercise_id))];
  const names = new Map(ids.length ? ((await db.from("exercises").select("id, name").in("id", ids).limit(10)).data ?? []).map((e) => [e.id, e.name]) : []);
  const logged = ((totals.data ?? []) as unknown as DayTotalsRow[]).filter((d) => Number(d.entry_count) > 0);
  const average = (pick: (d: DayTotalsRow) => number) => Math.round(logged.reduce((n, d) => n + pick(d), 0) / logged.length);

  return {
    checkIn: detail ? { id: detail.id, dueOn: detail.dueOn, formName: detail.formName, answers: detail.answers.map((a) => ({ label: a.label, value: answerText(a) })) } : null,
    week: { patterns: week.patterns.map((x) => x.summary), worth: week.mismatches.map((x) => x.note) },
    weight: { current: overview.weight.current, change14: overview.weight.change14 },
    sessions: overview.sessions,
    foodDays: overview.foodDays,
    records: (records.data ?? []).map((r) => ({ exercise: names.get(r.exercise_id) ?? "Exercise", text: describePr(r.type, Number(r.value)), on: r.achieved_on })),
    nutrition: logged.length ? { avgKcal: average((d) => Number(d.kcal)), avgProtein: average((d) => Number(d.protein_g)), days: logged.length } : null,
    brief: ai?.stored?.brief ?? null,
  };
}
