import type { CheckInDetail } from "@/lib/data/checkins";
import { formatDMY } from "@/lib/format/au";
import { firstName } from "../names";
import type { UntrustedItem } from "../prompt-format";

/**
 * What the model is told about one check-in (D-090). Minimised on purpose: a first name, the goal type, the
 * numbers, and the client's own words, which travel separately so they can be wrapped as untrusted. No surname,
 * email, date of birth, photo or message history.
 */
export interface CheckInFacts {
  firstName: string;
  goal: string | null;
  dueOn: string;
  scales: { label: string; value: number; max: number }[];
  numbers: { label: string; value: number; unit: string | null }[];
  yesNo: { label: string; answer: "yes" | "no" }[];
  photoAdded: boolean;
  trends: { label: string; latest: number; changeSincePrevious: number | null; averageBefore: number | null }[];
  /** Categories the deterministic safety screen has open for this client. */
  safetyFlags: string[];
}

export interface CheckInInput {
  facts: CheckInFacts;
  untrusted: UntrustedItem[];
  /** The only text numbers in a reply may come from: the facts plus what the client wrote. */
  numbersSource: string;
  /** Same inputs, same key: the cache key (independent of any per-request nonce). */
  cacheInput: unknown;
}

export function buildCheckInInput(detail: CheckInDetail, goal: string | null, openFlagCategories: string[]): CheckInInput {
  const facts: CheckInFacts = {
    firstName: firstName(detail.clientName),
    goal,
    dueOn: formatDMY(detail.dueOn),
    scales: detail.answers.filter((a) => a.type === "scale" && a.valueNumber !== null).map((a) => ({ label: a.label, value: a.valueNumber as number, max: a.max })),
    numbers: detail.answers.filter((a) => a.type === "number" && a.valueNumber !== null).map((a) => ({ label: a.label, value: a.valueNumber as number, unit: a.unit })),
    yesNo: detail.answers.filter((a) => a.type === "yes_no" && a.valueBool !== null).map((a) => ({ label: a.label, answer: a.valueBool ? "yes" : "no" })),
    photoAdded: detail.answers.some((a) => a.type === "photo" && a.hasPhoto),
    trends: detail.trends.filter((t) => t.points.length > 1).map((t) => ({ label: t.label, latest: t.latest, changeSincePrevious: t.delta, averageBefore: t.baseline })),
    safetyFlags: [...new Set(openFlagCategories)].sort(),
  };
  const untrusted: UntrustedItem[] = detail.answers
    .filter((a) => a.type === "text" && a.valueText && a.valueText.trim() !== "")
    .map((a, i) => ({ label: `answer_${i + 1}`, text: `${a.label}\n${a.valueText}` }));
  return {
    facts,
    untrusted,
    numbersSource: `${JSON.stringify(facts)}\n${untrusted.map((u) => u.text).join("\n")}`,
    cacheInput: { facts, texts: untrusted.map((u) => u.text) },
  };
}
