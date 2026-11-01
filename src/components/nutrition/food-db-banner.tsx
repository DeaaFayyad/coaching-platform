import { InfoIcon } from "lucide-react";
import { FOOD_DB_BANNER_TEXT, showFoodDbBanner } from "@/lib/nutrition/banner";

/**
 * "Food database: TBC (placeholder data only)": visible to coaches and in development, never to clients in
 * production (D-039). The decision on the real food database is still open; see the README.
 */
export function FoodDbBanner({ role }: { role: "coach" | "client" }) {
  if (!showFoodDbBanner({ role, nodeEnv: process.env.NODE_ENV })) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
      <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <strong>{FOOD_DB_BANNER_TEXT}.</strong> Values for built-in foods are approximate demo data. Foods you create yourself are your own.
      </p>
    </div>
  );
}
