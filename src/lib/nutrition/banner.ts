/**
 * The "Food database: TBC (placeholder data only)" banner is shown to coaches, and to anyone in dev mode,
 * but never to clients in production (DECISIONS.md D-039).
 */
export const FOOD_DB_BANNER_TEXT = "Food database: TBC (placeholder data only)";

export function showFoodDbBanner(opts: { role: "coach" | "client" | null | undefined; nodeEnv: string | undefined }): boolean {
  return opts.role === "coach" || opts.nodeEnv === "development";
}
