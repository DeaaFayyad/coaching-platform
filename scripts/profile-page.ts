/**
 * Loads one page as a demo user, a few times, and prints how long the server took to answer. Pair it with a server started with
 * PERF_LOG=1 (see lib/supabase/perf.ts) to see which database calls that page makes:
 *
 *   PERF_LOG=1 npx next start -p 3101 > server.log
 *   LOAD_BASE_URL=http://localhost:3101 npx tsx --env-file=.env.local scripts/profile-page.ts coach /coach
 *
 * Prints each load's time window; the database calls the server logged inside it belong to that page.
 */
import { chromium } from "@playwright/test";

const base = process.env.LOAD_BASE_URL ?? "http://localhost:3101";
const password = process.env.E2E_PASSWORD ?? process.env.SEED_PASSWORD ?? "";
const emails = { coach: process.env.E2E_COACH_EMAIL ?? "coach.demo@example.com", client: process.env.E2E_CLIENT_EMAIL ?? "mia.demo@example.com" };

async function main() {
  const [who, ...paths] = process.argv.slice(2);
  if ((who !== "coach" && who !== "client") || paths.length === 0) throw new Error("usage: profile-page.ts coach|client /path [/path…]");
  if (!password) throw new Error("SEED_PASSWORD (or E2E_PASSWORD) is needed to sign in.");
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(emails[who]);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(coach|client)(\/|$)/);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500); // let the page the login redirected to finish, so it does not mix into the numbers
  const runs = Number(process.env.RUNS ?? 3);
  for (const path of paths) {
    for (let i = 0; i < runs; i++) {
      const started = Date.now();
      const res = await ctx.request.get(`${base}${path}`);
      await res.body();
      const ended = Date.now();
      // The window lets scripts/… or a one-liner pick this page's database calls out of the server log by their timestamps.
      console.log(`${who}${path} run ${i}: ${res.status()} in ${ended - started} ms  window ${new Date(started).toISOString()} ${new Date(ended).toISOString()}`);
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
