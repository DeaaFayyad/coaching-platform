import { plural } from "@/lib/format/plural";
import { formatDMY } from "@/lib/format/au";
import type { RecapStats } from "./stats";
import type { ShareOptions } from "./view";
import { countTitles } from "@/lib/stats/merge-prs";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 1 });

export interface CardLine {
  key: string;
  /** The big figure, already formatted. */
  value: string;
  label: string;
  /** A short extra line under it (kept short: it has to fit on a story card). */
  note?: string;
}

/**
 * What goes on a recap card, as plain data, so the on-screen card, the downloadable image and the tests all agree. Only what
 * the client chose is included; body weight is never included unless they turn it on (D-138), and the card never compares
 * them with anyone, shows a fall as a result, or mentions anything they missed.
 */
export function cardLines(s: RecapStats, o: ShareOptions): CardLine[] {
  const out: CardLine[] = [];
  if (o.sessions) out.push({ key: "sessions", value: nf.format(s.sessions), label: s.sessions === 1 ? "workout this month" : "workouts this month", note: `${nf.format(s.totalSessions)} in total` });
  if (o.totalLifted) out.push({ key: "lifted", value: `${nf.format(s.kgLifted)} kg`, label: "lifted this month", note: `${nf.format(s.totalKgLifted)} kg in total` });
  if (o.strength && s.lift) out.push({ key: "strength", value: `+${nf1.format(s.lift.deltaKg)} kg`, label: `${s.lift.name.replace(/,? estimated.*$/i, "")}`, note: `${nf1.format(s.lift.thenKg)} to ${nf1.format(s.lift.nowKg)} kg` });
  if (o.consistency && s.weeksInPeriod > 0 && s.goodWeeks > 0) out.push({ key: "consistency", value: `${s.goodWeeks} of ${s.weeksInPeriod}`, label: "good weeks" });
  // The same lift going up twice is one line saying so, not the same words twice.
  const named = countTitles(s.milestones);
  if (o.milestones && named.length > 0) out.push({ key: "milestones", value: named.length === 1 ? "1 milestone" : `${plural(named.length, "milestone")}`, label: named.slice(0, 2).join(" · ") });
  if (o.weight && s.weight && s.weight.deltaKg !== 0) out.push({ key: "weight", value: `${s.weight.deltaKg > 0 ? "+" : "−"}${nf1.format(Math.abs(s.weight.deltaKg))} kg`, label: "7-day average weight", note: `${nf1.format(s.weight.thenKg)} to ${nf1.format(s.weight.nowKg)} kg` });
  return out;
}

export const periodLabel = (s: RecapStats) => `${formatDMY(s.periodStart)} to ${formatDMY(s.periodEnd)}`;

export interface PhotoChoice {
  takenOn: string;
  pose: string;
  url: string | null;
}

/** The oldest and newest photo of the same pose on different days (front first), or null: the card's optional before and after. */
export function pickPhotoPair(photos: PhotoChoice[]): { then: PhotoChoice; now: PhotoChoice } | null {
  const usable = photos.filter((p) => p.url);
  for (const pose of ["front", ...new Set(usable.map((p) => p.pose))]) {
    const same = usable.filter((p) => p.pose === pose).sort((a, b) => a.takenOn.localeCompare(b.takenOn));
    if (same.length >= 2 && same[0].takenOn !== same[same.length - 1].takenOn) return { then: same[0], now: same[same.length - 1] };
  }
  return null;
}
