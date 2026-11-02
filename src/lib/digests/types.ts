import { addDays, weekStart, type YMD } from "@/lib/format/au";

/**
 * A weekly digest is two things: STATS computed by code (never by a model) and WORDS, which a model may draft and a
 * coach must approve (D-097). The words may only use numbers that are in the stats.
 */
export interface DigestStats {
  weekStart: YMD;
  sessionsCompleted: number;
  /** Sessions the program planned for the week, if the client has an active program. */
  sessionsPlanned: number | null;
  daysLogged: number;
  adherencePct: number | null;
  /** Change in smoothed weight over the week (kg), if there is enough data. */
  weightChangeKg: number | null;
  checkIn: "submitted" | "missed" | "none";
}

/** The Monday that started the most recent full week (the week a digest looks back on). */
export const digestWeekFor = (today: YMD): YMD => addDays(weekStart(today), -7);

export interface DigestText {
  headline: string;
  wins: string[];
  focus: string[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The wording when AI is off, unavailable, or not allowed for this client: built only from the stats, so a digest
 * can always be produced and is still reviewed before it goes anywhere.
 */
export function fallbackDigestText(stats: DigestStats): DigestText {
  const wins: string[] = [];
  if (stats.sessionsCompleted > 0) wins.push(stats.sessionsPlanned ? `Completed ${stats.sessionsCompleted} of ${plural(stats.sessionsPlanned, "planned session", "planned sessions")}` : `Completed ${plural(stats.sessionsCompleted, "session", "sessions")}`);
  if (stats.daysLogged >= 5) wins.push(`Logged your food on ${stats.daysLogged} days`);
  if (stats.checkIn === "submitted") wins.push("Sent your weekly check-in");
  return { headline: "Your week at a glance", wins: wins.slice(0, 3), focus: [] };
}

/** True when there is nothing worth sending. */
export const isQuietWeek = (s: DigestStats) => s.sessionsCompleted === 0 && s.daysLogged === 0 && s.checkIn !== "submitted";

/**
 * Things worth a second look before a summary reaches a client. Empty means fine to send. Kind about quiet weeks on
 * purpose: a row of zeros under a headline can read as a telling-off, and a quiet week is when a client most needs a person.
 */
export function digestSendWarnings(text: { headline: string; wins: string[]; focus: string[] }, stats: Partial<DigestStats>): string[] {
  const warnings: string[] = [];
  if (text.wins.length === 0 && text.focus.length === 0) warnings.push("It has no written message, so your client would see only the numbers.");
  const quiet = (stats.sessionsCompleted ?? 0) === 0 && (stats.daysLogged ?? 0) === 0 && stats.checkIn !== "submitted";
  if (quiet) warnings.push("It was a quiet week (no sessions, no food logged, no check-in), so the numbers would be zeros. A personal message from you may land better than a row of zeros.");
  return warnings;
}
