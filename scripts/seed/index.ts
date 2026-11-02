/**
 * Seeds demo data into the Supabase project in .env.local. Idempotent: safe to run repeatedly.
 *
 *   npm run seed                 create/refresh the demo coach and clients
 *   npm run seed -- --reset      delete the demo users (and everything under them) first
 *
 * Requires SEED_PASSWORD (10+ characters) so you choose the demo password explicitly.
 * Demo users all have @example.com addresses (never deliverable), so no real inbox is ever emailed.
 *
 * Later phases add their data here (training, nutrition, check-ins...) as separate modules.
 */
 
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";
import { localDate } from "../../src/lib/format/au";
import { seedAi } from "./ai";
import { seedCheckIns } from "./checkins";
import { seedIdentity, DEMO_DOMAIN } from "./identity";
import { seedNutrition } from "./nutrition";
import { seedTraining } from "./training";
import type { SeedContext } from "./types";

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
  const result = await seedIdentity(ctx);
  console.log("Training:");
  await seedTraining(ctx, result);
  console.log("Nutrition, progress and habits:");
  const today = localDate(new Date(), "Australia/Sydney");
  await seedNutrition(ctx, result, today);
  console.log("Check-ins, messages and safety flags:");
  await seedCheckIns(ctx, result, today);
  console.log("AI settings:");
  await seedAi(ctx, result);

  console.log("\nDone.");
  console.log(`  Coach login:   ${result.coachEmail}`);
  console.log(`  Client logins: ${result.clientEmails.join(", ")}`);
  console.log("  Password:      the SEED_PASSWORD you set");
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
