export const METRIC_KEYS = ["weight_kg", "body_fat_pct", "waist_cm", "hips_cm", "chest_cm", "arm_cm", "thigh_cm"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

export const METRIC_META: Record<MetricKey, { label: string; unit: string; digits: number }> = {
  weight_kg: { label: "Weight", unit: "kg", digits: 1 },
  body_fat_pct: { label: "Body fat", unit: "%", digits: 1 },
  waist_cm: { label: "Waist", unit: "cm", digits: 1 },
  hips_cm: { label: "Hips", unit: "cm", digits: 1 },
  chest_cm: { label: "Chest", unit: "cm", digits: 1 },
  arm_cm: { label: "Arm", unit: "cm", digits: 1 },
  thigh_cm: { label: "Thigh", unit: "cm", digits: 1 },
};

export type MetricRow = { measured_on: string } & Partial<Record<MetricKey, number | string | null>>;

export interface MetricSummary {
  key: MetricKey;
  first: { date: string; value: number } | null;
  latest: { date: string; value: number } | null;
  /** latest minus first, rounded to 0.1; null with fewer than two readings. */
  change: number | null;
}

/** For each metric: the first and latest reading and the overall change. Rows may arrive in any order. */
export function summariseMetrics(rows: MetricRow[]): MetricSummary[] {
  const sorted = [...rows].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  return METRIC_KEYS.map((key) => {
    const readings = sorted.filter((r) => r[key] !== null && r[key] !== undefined).map((r) => ({ date: r.measured_on, value: Number(r[key]) }));
    const first = readings[0] ?? null;
    const latest = readings[readings.length - 1] ?? null;
    return {
      key,
      first,
      latest,
      change: first && latest && readings.length >= 2 ? Math.round((latest.value - first.value) * 10) / 10 : null,
    };
  });
}
