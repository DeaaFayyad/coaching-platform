/**
 * Seeds demo data into the Supabase project in .env.local. Idempotent: safe to run repeatedly. Every date is relative
 * to today (Sydney time), so the demo always looks "this week". Before writing, it moves any older demo history forward
 * (`seed:refresh`, needs DATABASE_URL), so what was added since the last seed does not drift further into the past.
 *
 *   npm run seed          create/refresh the demo coach and clients
 *   npm run seed:reset    delete the demo users (and everything under them), then seed from scratch
 *   npm run seed:refresh  only move the dates forward, writing nothing new
 *
 * Requires SEED_PASSWORD (10+ characters) so you choose the demo password explicitly.
 * Demo users all have @example.com addresses (never deliverable), so no real inbox is ever emailed.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";
import { localDate } from "../../src/lib/format/au";
import { seedAi } from "./ai";
import { seedCheckIns } from "./checkins";
import { seedHonest } from "./honest";
import { seedIdentity, DEMO_DOMAIN } from "./identity";
import { seedInvited } from "./invited";
import { seedNutrition } from "./nutrition";
import { seedPhotos } from "./photos";
import { refreshFromEnv } from "./refresh-env";
import { seedTraining } from "./training";
import type { SeedContext } from "./types";
import { verifySeed } from "./verify";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const password = process.env.SEED_PASSWORD;
  const reset = process.argv.includes("--reset");

  if (!url || !serviceKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.");
    process.exit(1);
  }
  if (!password || password.length < 10) {
    console.error("Set SEED_PASSWORD (at least 10 characters) in .env.local. It becomes the password of every demo user.");
    process.exit(1);
  }

  const host = new URL(url).host;
  console.log(`Seeding ${host} ...`);

  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const ctx: SeedContext = { admin, password };

  if (reset) await resetDemoUsers(ctx);
  const today = localDate(new Date(), "Australia/Sydney");
  if (!reset) {
    // Not worth stopping the seed for: everything the seed writes is dated from today anyway.
    try {
      console.log((await refreshFromEnv(today)) ?? "Refresh: skipped (no DATABASE_URL), so anything added since the last seed keeps its old date.");
    } catch (err) {
      console.warn(`Refresh: could not move older dates (${err instanceof Error ? err.message : String(err)}). The seed carries on.`);
    }
  }
  console.log(`Dates are relative to today (${today}).`);

  // Each step says which one failed. Every step clears and rewrites its own data, so after fixing the cause you can
  // simply run the seed again.
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T> => {
    console.log(`${name}:`);
    try {
      return await run();
    } catch (err) {
      console.error(`\nSeed stopped during "${name}":\n  ${err instanceof Error ? err.message : String(err)}\nNothing needs undoing: fix the cause and run the seed again.`);
      process.exit(1);
    }
  };

  const result = await step("People", () => seedIdentity(ctx));
  await step("Training", () => seedTraining(ctx, result));
  await step("Nutrition, progress and habits", () => seedNutrition(ctx, result, today));
  await step("Progress photos", () => seedPhotos(ctx, result, today));
  await step("Check-ins, messages and safety flags", () => seedCheckIns(ctx, result, today));
  await step("Quick logs, notes, recaps and engagement", () => seedHonest(ctx, result, today));
  await step("AI settings", () => seedAi(ctx, result));
  const invited = await step("An invited client who has not joined", () => seedInvited(ctx, result.coachId, today));

  const { counts, empty } = await step("Checking what was written", () => verifySeed(ctx, result));
  for (const [what, n] of Object.entries(counts)) console.log(`    ${what.padEnd(18)} ${n}`);
  if (empty.length > 0) {
    console.error(`\nThe seed finished but these came out empty: ${empty.join(", ")}. Something is wrong; please report it.`);
    process.exit(1);
  }

  // The day this demo is current to, so a later refresh knows how far to move it.
  const marked = await admin.auth.admin.updateUserById(result.coachId, { user_metadata: { demo_seeded_on: today } });
  if (marked.error) console.warn(`Could not note the seed date (${marked.error.message}); seed:refresh will work it out from the data.`);

  console.log("\nDone.");
  console.log(`  Coach login:   ${result.coachEmail}`);
  console.log(`  Client logins: ${result.clientEmails.join(", ")}`);
  // The public demo uses no passwords and no invites, and this output may land in a public job log.
  if (!process.env.DEMO_MODE) {
    console.log("  Password:      the SEED_PASSWORD you set");
    console.log(`  Invite link for Sam Rivera (invited, not joined; works once): ${invited.inviteUrl}`);
  }
}

async function resetDemoUsers({ admin }: SeedContext) {
  let removed = 0;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const user of data.users) {
      if (user.email?.endsWith(`.demo@${DEMO_DOMAIN}`)) {
        const { error: delError } = await admin.auth.admin.deleteUser(user.id);
        if (delError) throw delError;
        removed++;
      }
    }
    if (data.users.length < 200) break;
  }
  console.log(`Reset: removed ${removed} demo user(s).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
