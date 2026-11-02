import type { AnswerInput, Question } from "@/lib/checkins/types";

const NOTHING = /^(?:none|nothing|nil|n\/a|na|no|nope|nah|all\s+good|all\s+fine|fine|good|ok|okay|same|not\s+really|no\s+issues?|no\s+problems?)\b/i;

/**
 * Did this check-in say anything specific? A free-text answer of a sentence or more that is not just "nothing" or "all
 * good". Analytics keep only this yes/no (never the text) so a coach can see whether the specific questions are working.
 */
export function gaveSpecifics(answers: Pick<AnswerInput, "value_text">[]): boolean {
  return answers.some((a) => {
    const t = (a.value_text ?? "").trim();
    return t.length >= 20 && !NOTHING.test(t);
  });
}

/** Answers worth starting a check-in with, so the client only has to confirm what the app already knows (D-130). Pass only a weigh-in from today: a check-in records its weight as today's. */
export function prefillAnswers(questions: Question[], known: { latestWeightKg: number | null }): Record<string, AnswerInput> {
  const out: Record<string, AnswerInput> = {};
  for (const q of questions) {
    if (q.type === "number" && q.config.linked_metric === "weight_kg" && known.latestWeightKg != null) {
      out[q.id] = { question_id: q.id, value_number: known.latestWeightKg };
    }
  }
  return out;
}
