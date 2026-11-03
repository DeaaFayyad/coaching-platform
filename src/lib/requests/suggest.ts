import { detectThemes } from "@/lib/ai/themes";
import type { RequestDraft, RequestType } from "./spec";
import { blankDraft } from "./spec";

/**
 * Requests worth suggesting to a coach. Plain rules over facts the coach already has (how long the client has been training, what
 * they said about pain in their own messages, which lifts are in their program). It never reads a photo, a video or an answer, and it
 * never sends anything: the coach sees each suggestion with its reason, edits it, and presses Send themselves.
 *
 * Each suggestion has a stable `key`, so one the coach dismissed or sent does not come back.
 */
export interface SuggestionFacts {
  /** Whole weeks since the client joined (0 in the first week). */
  weeksSinceJoined: number;
  /** Lifts in their current program, by name, with their ids. */
  programLifts: { id: string; name: string }[];
  /** A body area the client mentioned pain in, in their own messages to the coach (not a private note), recently. */
  painArea: string | null;
  /** Keys the coach has already sent or dismissed for this client. */
  decided: string[];
  /** Requests already open for this client (a type and exercise label), so nothing is asked twice. */
  openRequests: { type: RequestType; exerciseId: string | null }[];
}

export interface Suggestion {
  key: string;
  /** Why, in words the coach can read at a glance. */
  reason: string;
  draft: RequestDraft;
}

const COMPOUNDS: { match: RegExp; label: string }[] = [
  { match: /\bsquat\b/i, label: "Squat" },
  { match: /\bdeadlift\b/i, label: "Deadlift" },
  { match: /\bbench\b/i, label: "Bench press" },
  { match: /\boverhead press|shoulder press|military press\b/i, label: "Overhead press" },
];

/** A body area to the lift most likely involved, for "mentioned knee pain: want to see their squat?". */
const AREA_TO_LIFT: { area: RegExp; lift: RegExp; label: string }[] = [
  { area: /knee|quad|patella/i, lift: /squat|lunge|leg press/i, label: "squat" },
  { area: /back|spine|lumbar/i, lift: /deadlift|row|squat/i, label: "deadlift" },
  { area: /shoulder|rotator|delt/i, lift: /press|bench/i, label: "press" },
  { area: /elbow|wrist/i, lift: /bench|press|curl|row/i, label: "press" },
  { area: /hip|glute|groin/i, lift: /squat|deadlift|lunge/i, label: "squat" },
];

export function suggestRequests(f: SuggestionFacts): Suggestion[] {
  const out: Suggestion[] = [];
  const has = (type: RequestType, exerciseId: string | null) => f.openRequests.some((r) => r.type === type && r.exerciseId === exerciseId);
  const add = (s: Suggestion) => {
    if (!f.decided.includes(s.key) && !out.some((o) => o.key === s.key)) out.push(s);
  };

  // A pain mention comes first: the lift involved, on video.
  if (f.painArea) {
    const hit = AREA_TO_LIFT.find((m) => m.area.test(f.painArea!));
    const lift = hit ? f.programLifts.find((l) => hit.lift.test(l.name)) : undefined;
    if (lift && !has("form_check_video", lift.id)) {
      add({
        key: `pain-${lift.id}`,
        reason: `They mentioned their ${f.painArea!.toLowerCase()} in a message. A video of their ${lift.name} might help you see what's going on.`,
        draft: { ...blankDraft("form_check_video"), title: `${lift.name} form video`, instructions: "Film one working set from the side so I can see how it's moving. No need for a heavy set.", exerciseId: lift.id, exerciseLabel: lift.name, repeatUntilDone: true },
      });
    }
  }

  // A new client's first week: see their squat (or the first big lift in the program) so you know how they move.
  if (f.weeksSinceJoined <= 1) {
    const lift = COMPOUNDS.map((c) => ({ c, found: f.programLifts.find((l) => c.match.test(l.name)) })).find((x) => x.found);
    if (lift?.found && !has("form_check_video", lift.found.id)) {
      add({
        key: `week1-${lift.found.id}`,
        reason: `New this week. A ${lift.c.label.toLowerCase()} video helps you see how they move before the weights climb.`,
        draft: { ...blankDraft("form_check_video"), title: `${lift.found.name} form video`, instructions: "Film one working set from the side, whole body in frame. 20 to 30 seconds is plenty.", exerciseId: lift.found.id, exerciseLabel: lift.found.name, repeatUntilDone: true },
      });
    }
    if (!has("warmup_breakdown", null)) {
      add({
        key: "week1-warmup",
        reason: "New this week. Hearing how they warm up shows what they already know.",
        draft: { ...blankDraft("warmup_breakdown"), title: "Walk me through your warm-up", instructions: "Show me, or write it out, what you do before your first working set.", reminderMode: "any_workout" },
      });
    }
  }
  return out.slice(0, 3);
}

const AREAS = ["shoulder", "knee", "hip", "elbow", "wrist", "ankle", "neck", "hamstring", "quad", "calf", "groin", "glute", "achilles", "lower back", "upper back", "back"];

/**
 * A body area a client mentioned in trouble, from their own messages to their coach (never a private note). Null when none of their
 * messages sound like pain or an injury, or no area is named. It names a place and nothing more: no diagnosis, no advice.
 */
export function painAreaIn(texts: string[]): string | null {
  for (const t of texts) {
    if (!detectThemes(t).includes("injury")) continue;
    const lower = t.toLowerCase();
    const area = AREAS.find((a) => new RegExp(`\\b${a}s?\\b`).test(lower));
    if (area) return area;
  }
  return null;
}
