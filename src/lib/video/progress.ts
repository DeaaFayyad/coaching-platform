import { VIDEO_LIMITS } from "@/lib/config";

/**
 * What someone has actually watched: the stretches played, merged, so rewinding doesn't count twice and skipping to the end
 * doesn't count at all.
 */
export class WatchTracker {
  private spans: [number, number][] = [];
  private last: number | null = null;

  /** Call as playback moves. A gap too big to be playback (even at double speed) is a jump, not watching. */
  tick(position: number) {
    if (this.last !== null && position > this.last && position - this.last <= 2.5) this.add(this.last, position);
    this.last = position;
  }

  /** The person moved the playhead, or paused. */
  jump() {
    this.last = null;
  }

  private add(from: number, to: number) {
    const spans = [...this.spans, [from, to] as [number, number]].sort((a, b) => a[0] - b[0]);
    this.spans = spans.reduce<[number, number][]>((merged, span) => {
      const previous = merged.at(-1);
      if (previous && span[0] <= previous[1] + 0.05) previous[1] = Math.max(previous[1], span[1]);
      else merged.push([...span]);
      return merged;
    }, []);
  }

  get seconds(): number {
    return this.spans.reduce((total, [from, to]) => total + (to - from), 0);
  }
}

/** Watched time carried from earlier visits plus this one, never more than the video's length. */
export const totalWatched = (before: number, now: number, duration: number): number => Math.round(Math.min(duration, before + now) * 10) / 10;

export const isComplete = (watched: number, duration: number): boolean => duration > 0 && watched >= duration * VIDEO_LIMITS.completedFraction;

/** The coach may send a gentle hello about a video that has sat unwatched for a couple of days. Never automatic. */
export function canNudge(publishedAt: string | null, watched: boolean, now: Date): boolean {
  return !watched && publishedAt !== null && now.getTime() - new Date(publishedAt).getTime() >= VIDEO_LIMITS.nudgeAfterHours * 3_600_000;
}

/** Where to pick up from: not for the first few seconds, and not at the very end. */
export const resumeAt = (lastPosition: number, duration: number): number => (lastPosition > 5 && lastPosition < duration - 5 ? lastPosition : 0);

/** "…/media?token=x#t=5,25" (a trimmed video on the mock provider): the part of the file that is the video. */
export function clipWindow(src: string): { from: number; to: number | null } {
  const found = /#t=([\d.]+)(?:,([\d.]+))?$/.exec(src);
  return found ? { from: Number(found[1]), to: found[2] ? Number(found[2]) : null } : { from: 0, to: null };
}
