/** Chapters made while recording: "Mark moment" and the data chips. Pure, shared by the recorder, the server and the player. */
export const DATA_MOMENTS = [
  { kind: "weight_trend", label: "Weight trend" },
  { kind: "strength_prs", label: "Strength PRs" },
  { kind: "consistency", label: "Consistency" },
  { kind: "nutrition", label: "Nutrition" },
] as const;
export type DataMomentKind = (typeof DATA_MOMENTS)[number]["kind"];

export interface Mark {
  atS: number;
  label: string;
  dataKind: DataMomentKind | null;
}

export const MAX_CHAPTERS = 40;

/** Rounded, in order, inside the video, never two in the same second, and each with a name. */
export function chaptersFromMarks(marks: Mark[], durationS: number): { start_s: number; title: string; data_ref: { kind: DataMomentKind } | null }[] {
  const seen = new Set<number>();
  return [...marks]
    .sort((a, b) => a.atS - b.atS)
    .map((m) => ({ ...m, atS: Math.max(0, Math.floor(m.atS)) }))
    .filter((m) => m.atS <= Math.floor(durationS) && !seen.has(m.atS) && !!seen.add(m.atS))
    .slice(0, MAX_CHAPTERS)
    .map((m, i) => ({
      start_s: m.atS,
      title: (m.label.trim() || DATA_MOMENTS.find((d) => d.kind === m.dataKind)?.label || `Moment ${i + 1}`).slice(0, 80),
      data_ref: m.dataKind ? { kind: m.dataKind } : null,
    }));
}

/** Where a chapter lands once the start and end have been cut off, or null if it was cut away. */
export function chapterAfterTrim(startS: number, trim: { startS: number; endS: number | null }): number | null {
  if (trim.endS !== null && startS >= trim.endS) return null;
  return Math.max(0, Math.round((startS - trim.startS) * 100) / 100);
}
