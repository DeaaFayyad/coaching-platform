import { addDays, formatWeekdayDM, type YMD } from "@/lib/format/au";
import type { AnswerKind, DueKind, ReminderMode, RequestStatus, RequestType } from "./spec";
import { TYPE_SPECS } from "./spec";

/**
 * When and how often a request is brought up. Pure, so the rules a client lives with ("it never nags", "it never blocks finishing")
 * are tested, not hoped for.
 */
export interface ClientRequest {
  id: string;
  type: RequestType;
  title: string;
  instructions: string;
  exerciseId: string | null;
  exerciseLabel: string;
  exampleUrl: string | null;
  dueKind: DueKind;
  dueOn: string | null;
  reminderMode: ReminderMode;
  repeatUntilDone: boolean;
  repeatCap: number;
  status: RequestStatus;
  /** The coach's reason when they asked for another go. */
  redoReason: string;
}

/** Waiting for an answer (never answered, or asked to try again). */
export const needsAnswer = (r: Pick<ClientRequest, "status">) => r.status === "open" || r.status === "needs_redo";

/**
 * How many times one request may be brought up in one workout. A request that is not "repeat until done" is brought up once; one that
 * repeats is capped (default 3, never more than 10).
 */
export const maxPrompts = (r: Pick<ClientRequest, "repeatUntilDone" | "repeatCap">) => (r.repeatUntilDone ? Math.max(1, Math.min(10, r.repeatCap)) : 1);

/** The client's quiet window: between these local hours nothing is brought up during a workout beyond what they open themselves. */
export const QUIET_HOURS = { startHour: 21, endHour: 7 } as const;

export function isQuietTime(localHour: number, window: { startHour: number; endHour: number } = QUIET_HOURS): boolean {
  const h = ((Math.floor(localHour) % 24) + 24) % 24;
  return window.startHour > window.endHour ? h >= window.startHour || h < window.endHour : h >= window.startHour && h < window.endHour;
}

/** The hour (0-23) in a time zone. */
export function localHour(now: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone }).format(now);
  return Number(h) % 24;
}

/** The moments in a workout a request can come up. `finish` is the finish sheet, `end` the checklist at the bottom of the exercises. */
export type Moment = "start" | "enter_exercise" | "after_set" | "after_exercise" | "finish";

export interface PromptContext {
  moment: Moment;
  /** The exercise just opened, worked, or finished (null at `start` and `finish`). */
  exerciseId: string | null;
  /** How many times each request has already been brought up in this workout. */
  shown: Record<string, number>;
  quiet: boolean;
  /** At `finish`: the exercises they did, so a request tied to one of them can be offered once more. */
  doneExerciseIds?: string[];
}

/**
 * Which requests to bring up right now. Rules:
 *  - only ones still waiting for an answer;
 *  - "when they reach this exercise" comes up on that exercise (when they open it, then gently after a set and after the exercise);
 *  - "during any workout" comes up once the workout opens;
 *  - "end of workout" comes up on the finish sheet (and sits as a tick-off item at the bottom of the exercises, which is not a prompt);
 *  - on the finish sheet anything still waiting that belongs to this workout is offered once more ("Do it now" or "Later");
 *  - never more than `maxPrompts` for one request in one workout;
 *  - in the client's quiet hours, only what they open themselves (an exercise card) and the finish list: no re-prompts.
 * Nothing here can stop a workout from being finished.
 */
export function promptsFor(requests: ClientRequest[], ctx: PromptContext): ClientRequest[] {
  const quietOk = (m: Moment) => !ctx.quiet || m === "enter_exercise" || m === "finish";
  if (!quietOk(ctx.moment)) return [];
  return requests.filter((r) => {
    if (!needsAnswer(r) || (ctx.shown[r.id] ?? 0) >= maxPrompts(r)) return false;
    switch (r.reminderMode) {
      case "at_exercise":
        if (!r.exerciseId) return false;
        if (ctx.moment === "finish") return !!ctx.doneExerciseIds?.includes(r.exerciseId);
        if (ctx.exerciseId !== r.exerciseId) return false;
        return ctx.moment === "enter_exercise" || ctx.moment === "after_set" || ctx.moment === "after_exercise";
      case "any_workout":
        return ctx.moment === "start" || ctx.moment === "finish";
      case "end_of_workout":
        return ctx.moment === "finish";
      default:
        return false;
    }
  });
}

// --- what is in front of the client during one workout ----------------------------------------------------------

/**
 * Everything the workout screen remembers about reminders: how often each request has come up, which the client has put off for
 * the rest of the workout ("Not today") or already answered, and which cards are in front of them now. Plain data, and every change
 * below is a pure function, so "it never nags" is tested.
 */
export interface PromptState {
  shown: Record<string, number>;
  silenced: string[];
  answered: string[];
  /** Cards on screen, by where they sit: an exercise id, "start" or "finish". */
  visible: Record<string, string[]>;
}

export const initialPromptState = (shown: Record<string, number> = {}): PromptState => ({ shown: { ...shown }, silenced: [], answered: [], visible: {} });

export interface BringResult {
  state: PromptState;
  /** Requests that came up just now (each counted once), so the app can note that a reminder was shown. */
  newlyShown: string[];
}

/** Bring up whatever is due at this moment. A card already on screen stays and is not counted again. */
export function bring(state: PromptState, requests: ClientRequest[], ctx: { moment: Moment; exerciseId: string | null; quiet: boolean; doneExerciseIds?: string[] }): BringResult {
  const live = requests.filter((r) => !state.silenced.includes(r.id) && !state.answered.includes(r.id));
  const key = ctx.moment === "finish" ? "finish" : (ctx.exerciseId ?? "start");
  const already = state.visible[key] ?? [];
  const fresh = promptsFor(live, { ...ctx, shown: state.shown })
    .map((r) => r.id)
    .filter((id) => !already.includes(id));
  if (fresh.length === 0) return { state, newlyShown: [] };
  const shown = { ...state.shown };
  for (const id of fresh) shown[id] = (shown[id] ?? 0) + 1;
  return { state: { ...state, shown, visible: { ...state.visible, [key]: [...already, ...fresh] } }, newlyShown: fresh };
}

const withoutCard = (visible: Record<string, string[]>, id: string) => Object.fromEntries(Object.entries(visible).map(([k, ids]) => [k, ids.filter((x) => x !== id)]));

/** "Later": the card goes away, and may come up again at a later moment (within the cap). */
export const later = (state: PromptState, id: string): PromptState => ({ ...state, visible: withoutCard(state.visible, id) });
/** "Not today": nothing more about this request for the rest of the workout. */
export const silence = (state: PromptState, id: string): PromptState => ({ ...state, silenced: [...new Set([...state.silenced, id])], visible: withoutCard(state.visible, id) });
/** They answered it. */
export const answered = (state: PromptState, id: string): PromptState => ({ ...state, answered: [...new Set([...state.answered, id])], visible: withoutCard(state.visible, id) });

/** The cards to show at one place. */
export const cardsAt = (state: PromptState, requests: ClientRequest[], key: string): ClientRequest[] => (state.visible[key] ?? []).map((id) => requests.find((r) => r.id === id)).filter((r): r is ClientRequest => !!r);

/** The tick-off items at the bottom of a workout's exercise list: end-of-workout requests still waiting. */
export const checklistItems = (requests: ClientRequest[]) => requests.filter((r) => needsAnswer(r) && r.reminderMode === "end_of_workout");

/** What the finish screen lists: anything the client could still do now (an end-of-workout item, or one linked to a lift they just did). */
export function finishList(requests: ClientRequest[], exerciseIdsDone: string[]): ClientRequest[] {
  return requests.filter((r) => needsAnswer(r) && (r.reminderMode === "end_of_workout" || r.reminderMode === "any_workout" || (r.reminderMode === "at_exercise" && !!r.exerciseId && exerciseIdsDone.includes(r.exerciseId))));
}

/** Requests that belong on the Today card: everything waiting, soonest first (a date, then newest), except check-in-only ones. */
export function todayList(requests: ClientRequest[]): ClientRequest[] {
  return requests
    .filter((r) => needsAnswer(r) && r.reminderMode !== "next_check_in")
    .sort((a, b) => (a.dueOn ?? "9999-12-31").localeCompare(b.dueOn ?? "9999-12-31") || a.title.localeCompare(b.title));
}

/** Requests shown beside the check-in. */
export const checkInList = (requests: ClientRequest[]) => requests.filter((r) => needsAnswer(r) && r.reminderMode === "next_check_in");

/** A friendly line about timing, or "" for no rush. Never says "due" or "overdue" to a client. */
export function timingLine(r: Pick<ClientRequest, "dueKind" | "dueOn">, today: YMD): string {
  if (r.dueKind === "this_session") return "Your coach would love this from your next workout";
  if (r.dueKind === "by_date" && r.dueOn) {
    if (r.dueOn < today) return "Whenever you can: your coach is still keen to see it";
    if (r.dueOn === today) return "Your coach is hoping for this today";
    if (r.dueOn <= addDays(today, 1)) return "Your coach is hoping for this tomorrow";
    return `Your coach is hoping for this by ${formatWeekdayDM(r.dueOn)}`;
  }
  return "";
}

/** The main button for a request: what the client does first. */
export function primaryAnswer(type: RequestType): AnswerKind {
  return TYPE_SPECS[type].answers[0];
}

export const PRIMARY_LABEL: Record<AnswerKind, string> = { video: "Record a video", photo: "Add a photo", text: "Write an answer", number: "Enter it" };

/**
 * The completion rate for the Engagement page: of the requests sent in the period, the share that have an answer. A request the coach
 * closed without ever getting an answer ("no longer needed") is left out, so withdrawing one never counts against the client.
 */
export function completionRate(requests: { status: RequestStatus; answered: boolean }[]): { sent: number; answered: number; rate: number | null } {
  const counted = requests.filter((r) => !(r.status === "closed" && !r.answered));
  const answered = counted.filter((r) => r.answered).length;
  return { sent: counted.length, answered, rate: counted.length === 0 ? null : Math.round((answered / counted.length) * 100) };
}
