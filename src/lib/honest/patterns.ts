import { addDays, formatWeekdayDM, weekdayMon0, type YMD } from "@/lib/format/au";
import { LOG_REASON_LABELS, type LogReason, type LogState } from "./constants";

/**
 * Rules find the patterns; a language model may only put them into words (D-134). Everything here is plain counting over
 * what the coach is allowed to read (shared quick logs, after release) plus the app's own data, so it works with AI off,
 * cannot be talked into anything by what a client wrote, and never produces a number that is not a count of something.
 * The wording is neutral on purpose: it describes, it does not judge.
 */
export interface WeekLog {
  date: YMD;
  training: LogState | null;
  nutrition: LogState | null;
  reasons: LogReason[];
}

export type PatternId = "stress" | "poor_sleep" | "weekend_off" | "social_event" | "run_of_off_days" | "sick_or_injured";
export interface Pattern {
  id: PatternId;
  summary: string;
  days: YMD[];
}

const isOff = (l: WeekLog) => l.training === "off" || l.nutrition === "off";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sorted = (logs: WeekLog[]) => [...logs].sort((a, b) => a.date.localeCompare(b.date));

/** Longest runs of consecutive calendar days that were each off. */
function runsOfOffDays(logs: WeekLog[]): YMD[][] {
  const offDays = sorted(logs).filter(isOff).map((l) => l.date);
  const runs: YMD[][] = [];
  for (const d of offDays) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[last.length - 1], 1) === d) last.push(d);
    else runs.push([d]);
  }
  return runs;
}

/** What shows up more than once in the logs the coach can read. Most-telling first. */
export function detectPatterns(logs: WeekLog[]): Pattern[] {
  const out: Pattern[] = [];
  const offs = logs.filter(isOff);
  const withReason = (r: LogReason, from: WeekLog[] = logs) => from.filter((l) => l.reasons.includes(r));

  const run = runsOfOffDays(logs).sort((a, b) => b.length - a.length)[0];
  if (run && run.length >= 3) out.push({ id: "run_of_off_days", summary: `${run.length} off days in a row (${formatWeekdayDM(run[0])} to ${formatWeekdayDM(run[run.length - 1])}).`, days: run });

  const sick = withReason("sick_injured");
  if (sick.length >= 1) out.push({ id: "sick_or_injured", summary: `Sick or injured was named on ${plural(sick.length, "log")}.`, days: sick.map((l) => l.date) });

  const stress = withReason("stress");
  if (stress.length >= 3) out.push({ id: "stress", summary: `Stress was named on ${stress.length} of ${plural(logs.length, "log")}.`, days: stress.map((l) => l.date) });

  const sleepOff = withReason("poor_sleep", offs);
  if (offs.length >= 2 && sleepOff.length >= 2) out.push({ id: "poor_sleep", summary: `Poor sleep came with ${sleepOff.length} of the ${plural(offs.length, "off day")}.`, days: sleepOff.map((l) => l.date) });

  const weekendOff = offs.filter((l) => weekdayMon0(l.date) >= 5);
  if (weekendOff.length >= 2 && weekendOff.length * 2 >= offs.length) out.push({ id: "weekend_off", summary: `Off days cluster at weekends (${weekendOff.length} of ${offs.length}).`, days: weekendOff.map((l) => l.date) });

  const social = withReason("social_event");
  if (social.length >= 2) out.push({ id: "social_event", summary: `A social event was named on ${plural(social.length, "log")}.`, days: social.map((l) => l.date) });

  return out;
}

export type MismatchId = "on_plan_no_session" | "on_plan_no_food" | "off_but_trained";
export interface Mismatch {
  id: MismatchId;
  note: string;
  days: YMD[];
}

export interface SelfVsDataInput {
  logs: WeekLog[];
  sessionDates: YMD[];
  /** Weekdays (Monday = 0) the program schedules training on. Empty when there is no schedule. */
  scheduledWeekdays: number[];
  foodLoggedDates: YMD[];
  today: YMD;
}

const dayList = (days: YMD[]) => days.map((d) => formatWeekdayDM(d)).join(", ");

/**
 * Where what the client said and what the app recorded differ. Shown to the coach only, as "worth a conversation", never
 * to the client, and never as an accusation: a gap in logging looks the same as a skipped session from here, and the
 * third kind is a client being harder on themselves than the data is.
 */
export function selfVsData(i: SelfVsDataInput): Mismatch[] {
  const trained = new Set(i.sessionDates);
  const ate = new Set(i.foodLoggedDates);
  const out: Mismatch[] = [];
  const logs = i.logs.filter((l) => l.date <= i.today);

  const noSession = logs.filter((l) => l.training === "on_plan" && i.scheduledWeekdays.includes(weekdayMon0(l.date)) && !trained.has(l.date)).map((l) => l.date);
  if (noSession.length >= 2) out.push({ id: "on_plan_no_session", days: noSession, note: `Marked training as on plan on ${noSession.length} scheduled days with no session logged (${dayList(noSession)}). It may be a logging gap rather than a skipped session.` });

  // Only meaningful for someone who normally logs food: a client who never does would "mismatch" every day.
  const foodDaysInWindow = logs.filter((l) => ate.has(l.date)).length + i.foodLoggedDates.filter((d) => !logs.some((l) => l.date === d)).length;
  const noFood = logs.filter((l) => l.nutrition === "on_plan" && !ate.has(l.date)).map((l) => l.date);
  if (noFood.length >= 2 && foodDaysInWindow >= 3) out.push({ id: "on_plan_no_food", days: noFood, note: `Marked food as on plan on ${noFood.length} days with no food logged (${dayList(noFood)}).` });

  const hardOnSelf = logs.filter((l) => l.training === "off" && trained.has(l.date)).map((l) => l.date);
  if (hardOnSelf.length >= 2) out.push({ id: "off_but_trained", days: hardOnSelf, note: `Marked training as an off day on ${hardOnSelf.length} days when a session was logged (${dayList(hardOnSelf)}). They may be being harder on themselves than the data is.` });

  return out;
}

/** The reasons named most often, for the coach's one-line summary. */
export function topReasons(logs: WeekLog[], max = 3): { reason: LogReason; label: string; count: number }[] {
  const counts = new Map<LogReason, number>();
  for (const l of logs) for (const r of l.reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([reason, count]) => ({ reason, label: LOG_REASON_LABELS[reason], count }));
}
