import { addDays, daysBetween, localDate, type YMD } from "@/lib/format/au";

/**
 * Engagement for a coach's own clients, worked out from our own database (no third-party tracker). Pure: give it events and
 * clients and it returns plain numbers. What it counts is only that something happened (a hub view, a shared quick log, a
 * check-in), never what anyone wrote, and a note or log marked "Just for me" leaves no event at all (D-126), so it cannot
 * appear here. A client's activity is a fact about how they use the app, shown to their own coach only.
 */
export interface EngagementEvent {
  clientId: string;
  name: string;
  createdAt: string;
  props: Record<string, unknown>;
}

export interface EngagementClient {
  id: string;
  name: string;
  startDate: YMD;
}

export type Retention = boolean | null;

export interface ClientEngagement {
  clientId: string;
  name: string;
  daysActive30: number;
  hubViews30: number;
  quickLogs14: number;
  notes30: number;
  lastActive: YMD | null;
  /** Active in the two weeks up to each milestone day; null until the client has reached it. */
  retention: { d30: Retention; d60: Retention; d90: Retention };
}

export interface Engagement {
  clients: ClientEngagement[];
  totals: {
    clients: number;
    activeLast7: number;
    hubViewersLast7: number;
    /** Average days logged per client over the last 14, from shared quick logs. */
    quickLogDaysPerClient14: number;
    checkIns30: number;
    checkInsWithSpecifics30: number;
    helpNow30: number;
    congratsSent30: number;
    recaps: { generated: number; released: number; shared: number };
  };
  retention: { d30: { reached: number; kept: number }; d60: { reached: number; kept: number }; d90: { reached: number; kept: number } };
}

const WINDOW = 13;
/** Events that mean a person actually used the app, as opposed to something the coach did about them. */
const COACH_SIDE = new Set(["coach_congrats_sent", "recap_generated", "recap_released"]);

/** A check-in a client sent, and whether it said something specific (a yes/no worked out from the answers, never the words). */
export interface CheckInSent {
  clientId: string;
  /** When it was sent (an instant). */
  sentAt: string;
  specifics: boolean;
}

/**
 * `checkInsSent` is the check-ins themselves, which is where the truth is; the `checkin_submitted` events are only a fallback
 * for callers that cannot read them. Counting events alone showed "0 of 0" for every check-in sent before the events existed.
 */
export function summariseEngagement(input: { clients: EngagementClient[]; events: EngagementEvent[]; today: YMD; timeZone: string; checkInsSent?: CheckInSent[] }): Engagement {
  const { today, timeZone } = input;
  const byClient = new Map<string, { date: YMD; e: EngagementEvent }[]>();
  for (const e of input.events) {
    const list = byClient.get(e.clientId) ?? [];
    list.push({ date: localDate(e.createdAt, timeZone), e });
    byClient.set(e.clientId, list);
  }

  const clients: ClientEngagement[] = input.clients.map((c) => {
    const mine = (byClient.get(c.id) ?? []).filter((x) => !COACH_SIDE.has(x.e.name));
    const since = (n: number) => addDays(today, -(n - 1));
    const within = (from: YMD, to: YMD) => mine.filter((x) => x.date >= from && x.date <= to);
    const last30 = within(since(30), today);
    const keep = (day: 30 | 60 | 90): Retention => {
      const mark = addDays(c.startDate, day);
      if (daysBetween(c.startDate, today) < day) return null;
      return within(addDays(mark, -WINDOW), mark).length > 0;
    };
    const dates = [...new Set(mine.map((x) => x.date))].sort();
    return {
      clientId: c.id,
      name: c.name,
      daysActive30: new Set(last30.map((x) => x.date)).size,
      hubViews30: last30.filter((x) => x.e.name === "hub_viewed").length,
      quickLogs14: within(since(14), today).filter((x) => x.e.name === "quick_log_completed").length,
      notes30: last30.filter((x) => x.e.name === "journal_entry_created").length,
      lastActive: dates.length ? dates[dates.length - 1] : null,
      retention: { d30: keep(30), d60: keep(60), d90: keep(90) },
    };
  });

  const recent = (days: number) => input.events.filter((e) => localDate(e.createdAt, timeZone) >= addDays(today, -(days - 1)));
  const last7 = recent(7).filter((e) => !COACH_SIDE.has(e.name));
  const last30 = recent(30);
  const sent = input.checkInsSent
    ? input.checkInsSent.filter((c) => localDate(c.sentAt, timeZone) >= addDays(today, -29)).map((c) => c.specifics)
    : last30.filter((e) => e.name === "checkin_submitted").map((e) => e.props.specifics === true);
  const sum = (key: "d30" | "d60" | "d90") => ({ reached: clients.filter((c) => c.retention[key] !== null).length, kept: clients.filter((c) => c.retention[key] === true).length });

  return {
    clients,
    totals: {
      clients: input.clients.length,
      activeLast7: new Set(last7.map((e) => e.clientId)).size,
      hubViewersLast7: new Set(last7.filter((e) => e.name === "hub_viewed").map((e) => e.clientId)).size,
      quickLogDaysPerClient14: input.clients.length ? Math.round((clients.reduce((n, c) => n + c.quickLogs14, 0) / input.clients.length) * 10) / 10 : 0,
      checkIns30: sent.length,
      checkInsWithSpecifics30: sent.filter(Boolean).length,
      helpNow30: last30.filter((e) => e.name === "help_now_used").length,
      congratsSent30: last30.filter((e) => e.name === "coach_congrats_sent").length,
      recaps: {
        generated: input.events.filter((e) => e.name === "recap_generated").length,
        released: input.events.filter((e) => e.name === "recap_released").length,
        shared: input.events.filter((e) => e.name === "recap_shared").length,
      },
    },
    retention: { d30: sum("d30"), d60: sum("d60"), d90: sum("d90") },
  };
}
