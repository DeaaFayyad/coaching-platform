/** Runs the date refresh against DATABASE_URL and says in a sentence what happened. Null when there is no DATABASE_URL. */
import pg from "pg";
import type { YMD } from "../../src/lib/format/au";
import { formatDMY } from "../../src/lib/format/au";
import { refreshDemoDates, type RefreshResult } from "./refresh";

export function describeRefresh(r: RefreshResult): string {
  if (r.status === "no_demo") return "Refresh: no demo data here yet, so there is nothing to move.";
  if (r.status === "current") return `Refresh: the demo is already current (it ends ${formatDMY(r.anchor)}).${r.tidied > 0 ? ` ${r.tidied} time(s) that were later than now were set to now.` : ""}`;
  const added = r.addedSessions > 0 ? ` ${r.addedSessions} workout(s) were repeated from the week before to cover the days since.` : "";
  return `Refresh: moved ${r.clients} demo clients' history forward ${r.days} day(s) (training by ${r.trainingDays}, to stay on its weekdays), from ${formatDMY(r.anchor)}.${added}`;
}

export async function refreshFromEnv(today: YMD, options: { dryRun?: boolean } = {}): Promise<string | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const client = new pg.Client({ connectionString: url, ssl: local ? undefined : { rejectUnauthorized: false } });
  await client.connect();
  try {
    return `${options.dryRun ? "Dry run, nothing saved. " : ""}${describeRefresh(await refreshDemoDates(client, today, options))}`;
  } finally {
    await client.end();
  }
}
