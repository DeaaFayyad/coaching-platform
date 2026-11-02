import type { YMD } from "@/lib/format/au";

export interface HistoricAnswer {
  questionId: string;
  label: string;
  type: string;
  valueNumber: number | null;
}

export interface HistoricCheckIn {
  dueOn: YMD;
  answers: HistoricAnswer[];
}

export interface TrendPoint {
  date: YMD;
  value: number;
}

export interface QuestionTrend {
  questionId: string;
  label: string;
  points: TrendPoint[];
  latest: number;
  /** Change from the previous check-in; null if there is no previous answer. */
  delta: number | null;
  /** Mean of the earlier answers (excluding the latest), or null. */
  baseline: number | null;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Per-question history for the inbox: scale and number questions only, oldest to newest, the check-in being
 * reviewed last. Grouped by question id, so a renamed label still joins up with its history.
 */
export function buildTrends(history: HistoricCheckIn[], maxPoints = 8): QuestionTrend[] {
  const sorted = [...history].sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0));
  const byQuestion = new Map<string, { label: string; points: TrendPoint[] }>();
  for (const ci of sorted) {
    for (const a of ci.answers) {
      if ((a.type !== "scale" && a.type !== "number") || a.valueNumber === null) continue;
      const entry = byQuestion.get(a.questionId) ?? { label: a.label, points: [] };
      entry.label = a.label; // latest wording wins
      entry.points.push({ date: ci.dueOn, value: a.valueNumber });
      byQuestion.set(a.questionId, entry);
    }
  }
  const trends: QuestionTrend[] = [];
  for (const [questionId, { label, points }] of byQuestion) {
    const recent = points.slice(-maxPoints);
    const latest = recent[recent.length - 1];
    const earlier = recent.slice(0, -1);
    trends.push({
      questionId,
      label,
      points: recent,
      latest: latest.value,
      delta: earlier.length > 0 ? round1(latest.value - earlier[earlier.length - 1].value) : null,
      baseline: earlier.length > 0 ? round1(earlier.reduce((s, p) => s + p.value, 0) / earlier.length) : null,
    });
  }
  return trends;
}
