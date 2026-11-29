/**
 * npm run seed:refresh: moves the demo's history forward so it is current again (see scripts/seed/refresh.ts for what moves and how).
 * Needs DATABASE_URL, like db:migrate. Only the demo accounts are touched. `-- --dry` does it all and rolls it back.
 */
import { localDate } from "../src/lib/format/au";
import { refreshFromEnv } from "./seed/refresh-env";

async function main() {
  const done = await refreshFromEnv(localDate(new Date(), "Australia/Sydney"), { dryRun: process.argv.includes("--dry") });
  if (done === null) {
    console.error("DATABASE_URL is not set. Add it to .env.local (the same one `npm run db:migrate` uses).");
    process.exit(1);
  }
  console.log(done);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
