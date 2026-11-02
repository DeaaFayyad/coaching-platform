import "server-only";
import { getDayViews } from "@/lib/data/nutrition";
import { addDays, type YMD } from "@/lib/format/au";
import { weeklySummary } from "@/lib/nutrition/adherence";
import { weightTrend } from "@/lib/progress/moving-average";
import { localDate } from "@/lib/format/au";
import type { AskData } from "./ask-tools";
import type { Db } from "./features/shared";

/**
 * The real data behind the Ask tools. It runs as the signed-in coach, so row-level security means every query can only
 * ever see that coach's own clients (a model that was talked into asking for another coach's client gets nothing).
 * Clients whose AI switch is off are removed at the roster, and every other tool checks ids against that roster.
 */
export function supabaseAskData(db: Db, ctx: { today: YMD; timeZone: string }): AskData {
  const { today, timeZone } = ctx;
  return {
    async clients() {
      const { data, error } = await db.from("clients").select("id, full_name, status, goal_type, start_date, client_private(ai_excluded)").neq("status", "archived").order("full_name").limit(500);
      if (error) throw error;
      return data.filter((c) => !c.client_private?.ai_excluded).map((c) => ({ id: c.id, fullName: c.full_name, status: c.status, goal: c.goal_type, startDate: c.start_date }));
    },

    async overview(clientId) {
      const [weight, risk, checkIn, message] = await Promise.all([
        db.from("body_metrics").select("weight_kg").eq("client_id", clientId).not("weight_kg", "is", null).order("measured_on", { ascending: false }).limit(1),
        db.from("risk_scores").select("score, level, reason").eq("client_id", clientId).order("scored_on", { ascending: false }).limit(1),
        db.from("check_ins").select("id, due_on, state, review_status").eq("client_id", clientId).order("due_on", { ascending: false }).limit(1),
        db.from("messages").select("created_at").eq("client_id", clientId).eq("sender_role", "client").order("created_at", { ascending: false }).limit(1),
      ]);
      if (weight.error) throw weight.error;
      if (risk.error) throw risk.error;
      if (checkIn.error) throw checkIn.error;
      if (message.error) throw message.error;
      const ci = checkIn.data[0];
      const msg = message.data[0];
      return {
        latestWeightKg: weight.data[0]?.weight_kg == null ? null : Number(weight.data[0].weight_kg),
        risk: risk.data[0] ? { score: risk.data[0].score, level: risk.data[0].level, reason: risk.data[0].reason } : null,
        lastCheckIn: ci ? { id: ci.id, dueOn: ci.due_on, state: ci.state, reviewStatus: ci.review_status } : null,
        lastClientMessageOn: msg ? localDate(msg.created_at, timeZone) : null,
      };
    },

    async missedCheckIns(sinceDays) {
      const { data, error } = await db.from("check_ins").select("id, client_id, due_on").eq("state", "missed").gte("due_on", addDays(today, -sinceDays)).order("due_on", { ascending: false }).limit(50);
      if (error) throw error;
      return data.map((c) => ({ checkInId: c.id, clientId: c.client_id, dueOn: c.due_on }));
    },

    async weightTrend(clientId) {
      const { data, error } = await db.from("body_metrics").select("measured_on, weight_kg").eq("client_id", clientId).not("weight_kg", "is", null).gte("measured_on", addDays(today, -56)).order("measured_on").limit(80);
      if (error) throw error;
      const points = data.map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) }));
      const t = weightTrend(points);
      return { points: points.slice(-10).map((p) => ({ date: p.date, kg: p.weightKg })), change7: t.change7, change14: t.change14, current: t.current };
    },

    async adherence(clientId, days) {
      const views = await getDayViews(db, clientId, addDays(today, -days), addDays(today, -1));
      const s = weeklySummary(views.map((d) => ({ date: d.date, entryCount: d.entries.length, total: d.totals.total, targets: d.targets })));
      return { daysInPeriod: s.daysInPeriod, daysLogged: s.daysLogged, adherencePct: s.adherencePct };
    },

    async riskRanking(limit) {
      const { data, error } = await db.from("risk_scores").select("client_id, score, level, reason, scored_on").order("scored_on", { ascending: false }).order("score", { ascending: false }).limit(300);
      if (error) throw error;
      const latest = new Map<string, (typeof data)[number]>();
      for (const r of data) if (!latest.has(r.client_id)) latest.set(r.client_id, r);
      return [...latest.values()].sort((a, b) => b.score - a.score).slice(0, limit * 3).map((r) => ({ clientId: r.client_id, score: r.score, level: r.level, reason: r.reason }));
    },

    async recentCheckIns(clientId, limit) {
      const { data, error } = await db
        .from("check_ins")
        .select("id, due_on, state, check_in_answers(question_label, question_type, value_number, value_text)")
        .eq("client_id", clientId)
        .in("state", ["submitted", "missed"])
        .order("due_on", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data.map((c) => ({
        id: c.id,
        dueOn: c.due_on,
        state: c.state,
        scales: c.check_in_answers.filter((a) => a.question_type === "scale" && a.value_number !== null).map((a) => ({ label: a.question_label, value: Number(a.value_number) })),
        texts: c.check_in_answers.filter((a) => a.question_type === "text" && a.value_text).map((a) => `${a.question_label}: ${a.value_text}`),
      }));
    },

    async checkInsWithText(sinceDays) {
      const { data, error } = await db
        .from("check_ins")
        .select("id, client_id, due_on, check_in_answers(question_label, question_type, value_text)")
        .eq("state", "submitted")
        .gte("due_on", addDays(today, -sinceDays))
        .order("due_on", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data.map((c) => ({ id: c.id, clientId: c.client_id, dueOn: c.due_on, texts: c.check_in_answers.filter((a) => a.question_type === "text" && a.value_text).map((a) => a.value_text as string) }));
    },
  };
}
