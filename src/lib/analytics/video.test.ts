import { describe, expect, it } from "vitest";
import { summariseVideos, type ReviewVideo } from "./video";

const now = new Date("2026-12-11T00:00:00Z");
const video = (id: string, publishedAt: string, view: ReviewVideo["view"] = null, replied = false): ReviewVideo => ({ id, publishedAt, durationS: 100, view, replied });

describe("review video numbers", () => {
  it("counts watched within two days only among videos that have had their two days, or were watched sooner", () => {
    const stats = summariseVideos(
      [
        video("a", "2026-12-01T00:00:00Z", { firstViewedAt: "2026-12-02T00:00:00Z", watchedS: 100 }, true),
        video("b", "2026-12-01T00:00:00Z", { firstViewedAt: "2026-12-05T00:00:00Z", watchedS: 50 }),
        video("c", "2026-12-01T00:00:00Z"),
        video("d", "2026-12-10T12:00:00Z"),
        video("e", "2026-12-10T12:00:00Z", { firstViewedAt: "2026-12-10T13:00:00Z", watchedS: 250 }),
      ],
      now,
    );
    expect(stats).toEqual({ reviews: 5, within48: { watched: 2, of: 4 }, completion: 83, replied: 1 });
  });
  it("has nothing to average when nothing was watched", () => {
    expect(summariseVideos([video("a", "2026-12-01T00:00:00Z")], now).completion).toBeNull();
  });
});
