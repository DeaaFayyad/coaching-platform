/**
 * The "Food database: TBC (placeholder data only)" banner is for coaches. Clients never see it unless the deployment
 * opts in with NEXT_PUBLIC_SHOW_FOOD_DB_BANNER_TO_CLIENTS=1 (a demo or a development machine). Running `npm run dev` is
 * deliberately NOT enough on its own: that made the banner appear to a client on a developer's laptop (D-039, revised
 * in D-111).
 */
export const FOOD_DB_BANNER_TEXT = "Food database: TBC (placeholder data only)";

export function showFoodDbBanner(opts: { role: "coach" | "client" | null | undefined; showToClients?: boolean }): boolean {
  return opts.role === "coach" || (opts.role === "client" && opts.showToClients === true);
}
