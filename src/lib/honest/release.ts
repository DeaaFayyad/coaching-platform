import { localDate, type YMD } from "@/lib/format/au";
import { TYPO_WINDOW_MINUTES } from "./constants";

export type ReleaseMode = "at_check_in" | "immediately";

export interface ReleaseInput {
  /** When the entry was written. */
  createdAt: string;
  mode: ReleaseMode;
  /** The client's own check-ins: the one due on or after the entry's day decides. */
  checkIns: { dueOn: YMD; state: "pending" | "submitted" | "missed" | string }[];
  today: YMD;
  timeZone: string;
}

/**
 * Has the coach been able to read this shared entry? The database decides who can really read it
 * (`app.journal_released`); this mirrors the rule so the client's own screen can say so truthfully ("sealed until you send
 * your check-in" or "your coach can read this"). A test pins the two to the same cases.
 */
export function isReleased({ createdAt, mode, checkIns, today, timeZone }: ReleaseInput): boolean {
  if (mode === "immediately") return true;
  const day = localDate(createdAt, timeZone);
  return checkIns.some((c) => c.dueOn >= day && (c.state === "submitted" || c.dueOn <= today));
}

/** Can the client still change a shared entry? Until it is released, and for a few minutes after (typos). */
export function canStillEdit({ createdAt, now, released }: { createdAt: string; now: Date; released: boolean }): boolean {
  if (!released) return true;
  return now.getTime() - new Date(createdAt).getTime() < TYPO_WINDOW_MINUTES * 60_000;
}
