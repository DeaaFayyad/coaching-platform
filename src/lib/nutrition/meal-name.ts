import type { MealType } from "./types";

/** Which diary meal a plan meal belongs in, by its name ("Pre-workout snack" -> snacks). Defaults to snacks. */
export function mealTypeFromName(name: string): MealType {
  const n = name.toLowerCase();
  if (/(break\s?fast|brekkie|brekky|morning)/.test(n)) return "breakfast";
  if (/(lunch|midday)/.test(n)) return "lunch";
  if (/(dinner|supper|evening|tea\b)/.test(n)) return "dinner";
  return "snacks";
}
