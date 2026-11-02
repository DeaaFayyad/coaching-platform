/** "Training day" (already says so) or "Day 2 · rest day". Never "Training day · training day". */
export function planDayLabel(name: string, dayType: "training" | "rest" | null): string {
  if (!dayType) return name;
  const words = dayType === "training" ? "training day" : "rest day";
  const lower = name.toLowerCase();
  // Already says it, whether as "training day" or just "training" / "rest".
  const alreadySays = lower.includes(words) || new RegExp(`\\b${dayType}\\b`).test(lower);
  return alreadySays ? name : `${name} · ${words}`;
}
