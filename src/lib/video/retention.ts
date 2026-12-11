import { VIDEO_LIMITS } from "@/lib/config";

/**
 * Videos are kept for a year from publishing, then removed, never without notice: the coach is told a month ahead, and nothing
 * goes until a month after they were told, even if the telling ran late (PLAN-v4 section 9).
 */
const DAY = 86_400_000;

export interface Retained {
  retentionUntil: string;
  noticeAt: string | null;
}

export function retentionStep({ retentionUntil, noticeAt }: Retained, now: Date): "notice" | "delete" | null {
  const left = new Date(retentionUntil).getTime() - now.getTime();
  const notice = VIDEO_LIMITS.retentionNoticeDays * DAY;
  if (noticeAt === null) return left <= notice ? "notice" : null;
  return left <= 0 && now.getTime() - new Date(noticeAt).getTime() >= notice ? "delete" : null;
}

export function keptUntil(from: Date): Date {
  const until = new Date(from);
  until.setUTCMonth(until.getUTCMonth() + VIDEO_LIMITS.retentionMonths);
  return until;
}

/** When it will really go: not before the month's notice has run. */
export function removalDate({ retentionUntil, noticeAt }: Retained): Date {
  const earliest = noticeAt ? new Date(noticeAt).getTime() + VIDEO_LIMITS.retentionNoticeDays * DAY : 0;
  return new Date(Math.max(new Date(retentionUntil).getTime(), earliest));
}
