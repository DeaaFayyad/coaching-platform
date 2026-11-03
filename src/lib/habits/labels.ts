/**
 * The spoken label for a habit's value box: "Daily steps today" or "Water today (ml)". The unit is added only when the habit's
 * own name doesn't already say it, so a screen reader doesn't hear "Daily steps today (steps)".
 */
export function habitInputLabel(habit: { name: string; unit: string | null }): string {
  const unit = habit.unit?.trim();
  const sayUnit = unit && !habit.name.toLowerCase().includes(unit.toLowerCase());
  return `${habit.name} today${sayUnit ? ` (${unit})` : ""}`;
}
