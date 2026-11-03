/**
 * Three optional taps before a workout: how they slept, how sore they are, how much energy they have. 1 is the lowest answer and 3
 * the highest. It is never required, never blocks a workout, and no score is made from it: the coach reads it as three plain words.
 */
export const READINESS = [
  { key: "sleep", label: "Sleep", options: ["Rough", "OK", "Great"] },
  { key: "soreness", label: "Soreness", options: ["Fresh", "Some", "Very sore"] },
  { key: "energy", label: "Energy", options: ["Low", "Okay", "High"] },
] as const;

export type ReadinessKey = (typeof READINESS)[number]["key"];
export type ReadinessLevel = 1 | 2 | 3;
export type Readiness = Record<ReadinessKey, ReadinessLevel>;

export const isLevel = (v: unknown): v is ReadinessLevel => v === 1 || v === 2 || v === 3;

/** "Sleep OK · Soreness some · Energy high". Words only. */
export function describeReadiness(r: Readiness): string {
  return READINESS.map((q) => `${q.label} ${q.options[r[q.key] - 1].toLowerCase()}`).join(" · ");
}
