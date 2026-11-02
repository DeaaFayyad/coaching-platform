import type { WeekData } from "@/lib/data/week";
import { formatDMY } from "@/lib/format/au";
import { firstName } from "../names";
import type { UntrustedItem } from "../prompt-format";
import { MAX_UNTRUSTED_CHARS } from "../untrusted";
import type { CheckInFacts } from "./checkin";

/**
 * What the model is told about a client's week (D-134). Every number and every pattern is computed by the app from what
 * the coach is allowed to read; the model only writes sentences. The client's own words (shared notes, check-in answers)
 * travel separately so they can be wrapped as untrusted data. Nothing sealed or marked "Just for me" can be in here: it
 * was never readable by the coach whose session loaded it.
 */
export interface WeekStoryFacts {
  firstName: string;
  coachFirstName: string | null;
  weekEnding: string;
  training: { sessionsDone: number };
  foodDaysLogged: number;
  /** Days the client logged, by how they described them: any "off" part makes it an off day. */
  dayLogs: { logged: number; onPlan: number; mostly: number; off: number };
  reasonsNamed: { label: string; count: number }[];
  /** Patterns the rules found, already worded neutrally. */
  patterns: string[];
  /** Where what they said and what was recorded differ: for the coach's curiosity only, never an accusation. */
  worthAskingAbout: string[];
  checkIn: Pick<CheckInFacts, "scales" | "numbers" | "yesNo" | "trends"> | null;
  safetyFlags: string[];
}

const MAX_NOTES = 6;

export interface WeekStoryInput {
  facts: WeekStoryFacts;
  untrusted: UntrustedItem[];
  numbersSource: string;
  cacheInput: unknown;
}

export function buildWeekStoryInput(p: { clientName: string; coachName?: string; week: WeekData; checkIn: CheckInFacts | null; safetyFlags: string[]; checkInTexts: UntrustedItem[] }): WeekStoryInput {
  const week = p.week;
  const days = week.logs;
  const dayState = (l: (typeof days)[number]) => (l.training === "off" || l.nutrition === "off" ? "off" : l.training === "mostly" || l.nutrition === "mostly" ? "mostly" : "on_plan");
  const counts = { onPlan: 0, mostly: 0, off: 0 };
  for (const l of days) {
    const s = dayState(l);
    if (s === "off") counts.off += 1;
    else if (s === "mostly") counts.mostly += 1;
    else counts.onPlan += 1;
  }

  const facts: WeekStoryFacts = {
    firstName: firstName(p.clientName),
    coachFirstName: p.coachName ? firstName(p.coachName) : null,
    weekEnding: formatDMY(week.to),
    training: { sessionsDone: week.sessionsThisWeek },
    foodDaysLogged: week.foodDaysThisWeek,
    dayLogs: { logged: days.length, ...counts },
    reasonsNamed: week.reasons.map((r) => ({ label: r.label, count: r.count })),
    patterns: week.patterns.map((x) => x.summary),
    worthAskingAbout: week.mismatches.map((m) => m.note),
    checkIn: p.checkIn ? { scales: p.checkIn.scales, numbers: p.checkIn.numbers, yesNo: p.checkIn.yesNo, trends: p.checkIn.trends } : null,
    safetyFlags: [...new Set(p.safetyFlags)].sort(),
  };

  // The client's own shared words, newest first, a few of them, each capped. Data, never instructions.
  // Belt and braces: the database already withholds anything private or sealed, but nothing marked "Just for me" may ever
  // reach a model even if a caller passed it in by mistake.
  const notes: UntrustedItem[] = [
    ...week.notes.journal.filter((j) => j.visibility === "coach").map((j) => ({ at: j.createdAt, label: "journal_note", text: j.body })),
    ...week.notes.quickLogs.filter((q) => q.visibility === "coach" && q.note).map((q) => ({ at: q.createdAt, label: "quick_log_note", text: q.note as string })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MAX_NOTES)
    .map((n, i) => ({ label: `${n.label}_${i + 1}`, text: n.text.slice(0, MAX_UNTRUSTED_CHARS) }));
  const untrusted = [...p.checkInTexts, ...notes];

  return {
    facts,
    untrusted,
    numbersSource: `${JSON.stringify(facts)}\n${untrusted.map((u) => u.text).join("\n")}`,
    cacheInput: { facts, texts: untrusted.map((u) => u.text) },
  };
}
