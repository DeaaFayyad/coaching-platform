import { describe, expect, it } from "vitest";
import { isStalled, movingAverage, weightTrend, type WeightPoint } from "./moving-average";
import { summariseMetrics } from "./measurements";

const w = (date: string, weightKg: number): WeightPoint => ({ date, weightKg });

describe("movingAverage (7-day trailing, D-019)", () => {
  it("has no average until there are two distinct days in the window", () => {
    const s = movingAverage([w("2026-11-01", 80)]);
    expect(s).toEqual([{ date: "2026-11-01", weightKg: 80, average: null }]);
  });

  it("averages the weigh-ins in the trailing 7 calendar days", () => {
    const s = movingAverage([w("2026-11-01", 80), w("2026-11-02", 81), w("2026-11-03", 79)]);
    expect(s.map((p) => p.average)).toEqual([null, 80.5, 80]);
  });

  it("drops weigh-ins that fall outside the window", () => {
    const s = movingAverage([w("2026-11-01", 90), w("2026-11-07", 80), w("2026-11-08", 80)]);
    // On the 8th the window is 2 Nov to 8 Nov, so the 90 kg on the 1st no longer counts.
    expect(s[2].average).toBe(80);
    // On the 7th the window is 1 Nov to 7 Nov and still includes it.
    expect(s[1].average).toBe(85);
  });

  it("averages same-day duplicates first and sorts unordered input", () => {
    const s = movingAverage([w("2026-11-02", 82), w("2026-11-01", 80), w("2026-11-02", 80)]);
    expect(s.map((p) => [p.date, p.weightKg])).toEqual([["2026-11-01", 80], ["2026-11-02", 81]]);
    expect(s[1].average).toBe(80.5);
  });

  it("smooths a noisy series without mutating its input", () => {
    const input = [w("2026-11-01", 80.0), w("2026-11-02", 81.2), w("2026-11-03", 79.6), w("2026-11-04", 80.8)];
    const copy = JSON.stringify(input);
    const s = movingAverage(input);
    expect(JSON.stringify(input)).toBe(copy);
    expect(s[3].average).toBe(80.4);
  });

  it("returns nothing for no data", () => {
    expect(movingAverage([])).toEqual([]);
  });
});

describe("weightTrend", () => {
  it("reports no change without enough history", () => {
    const t = weightTrend([w("2026-11-01", 80), w("2026-11-02", 80)]);
    expect(t.change7).toBeNull();
    expect(t.current).toBe(80);
  });

  it("measures the change in the smoothed weight", () => {
    const pts: WeightPoint[] = [];
    for (let d = 0; d < 21; d++) pts.push(w(new Date(Date.UTC(2026, 9, 12 + d)).toISOString().slice(0, 10), 90 - d * 0.1));
    const t = weightTrend(pts);
    expect(t.change7).toBeCloseTo(-0.7, 1);
    expect(t.change14).toBeCloseTo(-1.4, 1);
  });

  it("is empty with no data", () => {
    expect(weightTrend([])).toEqual({ current: null, change7: null, change14: null });
  });
});

describe("isStalled", () => {
  const daily = (days: number, weight: (i: number) => number, end = "2026-11-21"): WeightPoint[] =>
    Array.from({ length: days }, (_, i) => {
      const d = new Date(Date.UTC(2026, 10, 21 - (days - 1 - i)));
      return w(d.toISOString().slice(0, 10), weight(i));
    }).filter((p) => p.date <= end);

  it("is true when weight has been flat for the full period", () => {
    expect(isStalled(daily(28, (i) => 90 + (i % 2 === 0 ? 0.3 : -0.3)), "2026-11-21")).toBe(true);
  });

  it("is false when weight is still moving", () => {
    expect(isStalled(daily(28, (i) => 92 - i * 0.15), "2026-11-21")).toBe(false);
  });

  it("is false without enough tracked history", () => {
    expect(isStalled(daily(10, () => 90), "2026-11-21")).toBe(false);
    expect(isStalled([], "2026-11-21")).toBe(false);
  });
});

describe("summariseMetrics", () => {
  it("finds first, latest and change per metric regardless of order", () => {
    const s = summariseMetrics([
      { measured_on: "2026-11-15", weight_kg: 82.4, waist_cm: null },
      { measured_on: "2026-10-01", weight_kg: 86.0, waist_cm: 92 },
      { measured_on: "2026-11-01", weight_kg: "84.1", waist_cm: 89.5 },
    ]);
    const weight = s.find((m) => m.key === "weight_kg")!;
    expect(weight.first).toEqual({ date: "2026-10-01", value: 86 });
    expect(weight.latest).toEqual({ date: "2026-11-15", value: 82.4 });
    expect(weight.change).toBe(-3.6);
    const waist = s.find((m) => m.key === "waist_cm")!;
    expect(waist.latest).toEqual({ date: "2026-11-01", value: 89.5 });
    expect(waist.change).toBe(-2.5);
  });

  it("has no change with a single reading and ignores metrics never logged", () => {
    const s = summariseMetrics([{ measured_on: "2026-11-01", weight_kg: 80 }]);
    expect(s.find((m) => m.key === "weight_kg")?.change).toBeNull();
    expect(s.find((m) => m.key === "arm_cm")).toMatchObject({ first: null, latest: null, change: null });
  });
});
