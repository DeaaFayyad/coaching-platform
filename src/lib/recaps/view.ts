import { z } from "zod";
import type { RecapStats } from "./stats";

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const n = z.number().finite();

export const recapStatsSchema: z.ZodType<RecapStats> = z.object({
  dayNumber: z.number().int().positive(),
  periodStart: ymd,
  periodEnd: ymd,
  sessions: n,
  kgLifted: n,
  totalSessions: n,
  totalKgLifted: n,
  weeksWithCoach: n,
  checkIns: n,
  lift: z.object({ name: z.string(), thenKg: n, nowKg: n, deltaKg: n }).nullable(),
  prs: z.array(z.object({ name: z.string(), on: ymd })),
  milestones: z.array(z.string()),
  goodWeeks: n,
  weeksInPeriod: n,
  weight: z.object({ thenKg: n, nowKg: n, deltaKg: n }).nullable(),
  hasPhotos: z.boolean(),
});

/** What a screen needs of one recap. `stats` is null if the stored numbers are not in the shape this code writes. */
export interface RecapView {
  id: string;
  clientId: string;
  dayNumber: number;
  periodStart: string;
  periodEnd: string;
  stats: RecapStats | null;
  caption: string;
  captionAi: boolean;
  status: "draft" | "released" | "discarded";
  releasedAt: string | null;
}

/** What the client may put on a card they share. Photos and body weight are off unless they turn them on. */
export interface ShareOptions {
  sessions: boolean;
  totalLifted: boolean;
  strength: boolean;
  milestones: boolean;
  consistency: boolean;
  photos: boolean;
  weight: boolean;
}

export const DEFAULT_SHARE: ShareOptions = { sessions: true, totalLifted: true, strength: true, milestones: true, consistency: true, photos: false, weight: false };
