import { addDays, daysBetween, weekdayMon0, type YMD } from "@/lib/format/au";

/**
 * Where a client is in their program today. Program weeks are consecutive 7-day blocks counted from the
 * program's start date (not calendar weeks), so a program that starts on a Wednesday has "week 1" run
 * Wednesday to Tuesday. Pure and unit tested.
 */
export interface PlanDay {
  id: string;
  name: string;
  position: number;
}

export interface PlanWeek {
  id: string;
  position: number;
  days: PlanDay[];
}

export interface PlanInput {
  startDate: YMD;
  /** 0 = Monday ... 6 = Sunday. When its length equals the number of days, day N maps to the Nth weekday. */
  weekdays: number[];
  weeks: PlanWeek[];
}

export interface SessionRef {
  id: string;
  programDayId: string | null;
  performedOn: YMD;
  completed: boolean;
}

export type DayState = "done" | "due_today" | "missed" | "upcoming" | "in_progress";

export interface DayStatus {
  dayId: string;
  name: string;
  state: DayState;
  /** Calendar date this day is scheduled for, when the program has a weekday schedule. */
  scheduledOn: YMD | null;
  /** The session that completed it (or the unfinished one in progress). */
  sessionId: string | null;
}

export interface WeekStatus {
  phase: "not_started" | "active" | "finished";
  weekIndex: number;
  totalWeeks: number;
  weekStart: YMD;
  weekEnd: YMD;
  days: DayStatus[];
  /** The day to highlight: scheduled for today if any, otherwise the first not yet done. */
  nextDayId: string | null;
  doneCount: number;
}

export function weekStatus(plan: PlanInput, sessions: SessionRef[], today: YMD): WeekStatus {
  const weeks = [...plan.weeks].sort((a, b) => a.position - b.position);
  const totalWeeks = weeks.length;
  const elapsed = daysBetween(plan.startDate, today);

  let phase: WeekStatus["phase"] = "active";
  let weekIndex: number;
  if (elapsed < 0) {
    phase = "not_started";
    weekIndex = 0;
  } else {
    weekIndex = Math.floor(elapsed / 7);
    if (weekIndex >= totalWeeks) {
      phase = "finished";
      weekIndex = Math.max(0, totalWeeks - 1);
    }
  }

  const week = weeks[weekIndex];
  const weekStart = addDays(plan.startDate, weekIndex * 7);
  const weekEnd = addDays(weekStart, 6);
  if (!week) {
    return { phase, weekIndex, totalWeeks, weekStart, weekEnd, days: [], nextDayId: null, doneCount: 0 };
  }

  const days = [...week.days].sort((a, b) => a.position - b.position);
  const sortedWeekdays = [...plan.weekdays].sort((a, b) => a - b);
  const mapped = sortedWeekdays.length === days.length && days.length > 0;

  const inWeek = (s: SessionRef) => s.performedOn >= weekStart && s.performedOn <= weekEnd;

  const statuses: DayStatus[] = days.map((day, i) => {
    let scheduledOn: YMD | null = null;
    if (mapped) {
      for (let offset = 0; offset < 7; offset++) {
        const candidate = addDays(weekStart, offset);
        if (weekdayMon0(candidate) === sortedWeekdays[i]) {
          scheduledOn = candidate;
          break;
        }
      }
    }

    const forDay = sessions.filter((s) => s.programDayId === day.id && inWeek(s));
    const completedSession = forDay.find((s) => s.completed);
    const openSession = forDay.find((s) => !s.completed);

    let state: DayState;
    if (completedSession) state = "done";
    else if (phase === "not_started") state = "upcoming";
    else if (openSession) state = "in_progress";
    else if (scheduledOn && scheduledOn === today) state = "due_today";
    else if (scheduledOn && scheduledOn < today) state = "missed";
    else state = "upcoming";

    return { dayId: day.id, name: day.name, state, scheduledOn, sessionId: (completedSession ?? openSession)?.id ?? null };
  });

  const doneCount = statuses.filter((d) => d.state === "done").length;
  const dueToday = statuses.find((d) => d.state === "due_today" || d.state === "in_progress");
  const nextDay = dueToday ?? statuses.find((d) => d.state !== "done");

  return { phase, weekIndex, totalWeeks, weekStart, weekEnd, days: statuses, nextDayId: nextDay?.dayId ?? null, doneCount };
}
