/** The three numbers about review videos on the Engagement page. Pure, so they are tested without a database. */
export interface ReviewVideo {
  id: string;
  publishedAt: string;
  durationS: number;
  /** The client's own viewing, if they have opened it. */
  view: { firstViewedAt: string; watchedS: number } | null;
  replied: boolean;
}

export interface VideoStats {
  reviews: number;
  /** Of the reviews whose two days are up (or that were watched sooner), how many were watched within them. */
  within48: { watched: number; of: number };
  /** Average share of a watched review that was played, 0 to 100. */
  completion: number | null;
  replied: number;
}

const HOURS_48 = 48 * 3600_000;

export function summariseVideos(videos: ReviewVideo[], now: Date): VideoStats {
  let watched = 0;
  let of = 0;
  const shares: number[] = [];
  for (const v of videos) {
    const published = new Date(v.publishedAt).getTime();
    const soon = v.view !== null && new Date(v.view.firstViewedAt).getTime() - published <= HOURS_48;
    if (soon) watched++;
    if (soon || now.getTime() - published >= HOURS_48) of++;
    if (v.view && v.durationS > 0) shares.push(Math.min(1, v.view.watchedS / v.durationS));
  }
  return {
    reviews: videos.length,
    within48: { watched, of },
    completion: shares.length ? Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100) : null,
    replied: videos.filter((v) => v.replied).length,
  };
}
