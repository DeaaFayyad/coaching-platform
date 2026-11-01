import { describe, expect, it } from "vitest";
import { fitWithin } from "./reencode";

describe("fitWithin", () => {
  it("scales the longest edge down to the limit, keeping the aspect ratio", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(3200, 3200, 800)).toEqual({ width: 800, height: 800 });
  });

  it("never upscales", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it("never produces a zero dimension", () => {
    expect(fitWithin(100000, 10).height).toBeGreaterThanOrEqual(1);
  });
});
