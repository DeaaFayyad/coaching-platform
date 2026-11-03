import { plural } from "@/lib/format/plural";
import { addDays, daysBetween, localDate, weekStart, type YMD } from "@/lib/format/au";
import { weightTrend, type WeightPoint } from "@/lib/progress/moving-average";

/** The few facts a coach wants at the top of a client's page. Counts and dates only: no client text. */
export interface ClientOverview {
  lastCheckIn: { state: "submitted" | "pending" | "missed"; dueOn: YMD; submittedOn: YMD | null } | null;
  /** This week, Monday to Sunday. `planned` is the number of training days in their active program (null when they have none). */
  sessions: { done: number; planned: number | null };
  foodDays: { logged: number; of: number };
  weight: { current: number | null; change14: number | null; lastOn: YMD | null };
  lastMessage: { fromClient: boolean; on: YMD } | null;
  risk: { score: number; level: string; reason: string } | null;
}

export interface OverviewRaw {
  checkIn: { due_on: string; state: "pending" | "submitted" | "missed"; submitted_at: string | null } | null;
  programWeekdays: number[] | null;
  sessionDates: string[]; // completed sessions, performed_on
  foodDates: string[]; // log_date of food entries in the last 7 days
  weights: { measured_on: string; weight_kg: number | string | null }[];
  lastMessage: { sender_role: "coach" | "client"; created_at: string } | null;
  risk: { score: number; level: string; reason: string } | null;
}

export const FOOD_WINDOW_DAYS = 7;

/** Pure: raw rows in, summary out. `today` is the coach's local date. */
export function buildOverview(raw: OverviewRaw, today: YMD, timeZone: string): ClientOverview {
  const monday = weekStart(today);
  const points: WeightPoint[] = raw.weights.filter((w) => w.weight_kg !== null).map((w) => ({ date: w.measured_on, weightKg: Number(w.weight_kg) }));
  const trend = weightTrend(points);
  const windowStart = addDays(today, -(FOOD_WINDOW_DAYS - 1));
  return {
    lastCheckIn: raw.checkIn ? { state: raw.checkIn.state, dueOn: raw.checkIn.due_on, submittedOn: raw.checkIn.submitted_at ? localDate(raw.checkIn.submitted_at, timeZone) : null } : null,
    sessions: {
      done: raw.sessionDates.filter((d) => d >= monday && d <= today).length,
      planned: raw.programWeekdays ? raw.programWeekdays.length : null,
    },
    foodDays: { logged: new Set(raw.foodDates.filter((d) => d >= windowStart && d <= today)).size, of: FOOD_WINDOW_DAYS },
    weight: { current: trend.current, change14: trend.change14, lastOn: points.length ? points[points.length - 1].date : null },
    lastMessage: raw.lastMessage ? { fromClient: raw.lastMessage.sender_role === "client", on: localDate(raw.lastMessage.created_at, timeZone) } : null,
    risk: raw.risk,
  };
}

/** "3 days ago", "today": for the summary tiles. */
export function agoLabel(on: YMD, today: YMD): string {
  const d = daysBetween(on, today);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${plural(d, "day")} ago`;
}
