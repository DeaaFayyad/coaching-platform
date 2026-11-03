/**
 * Screenshots of interactive states that a plain page load can't show (an open sheet, a search with no match, a form). Uses the dev
 * previews, so no database is needed.   UI_BASE_URL=http://localhost:3100 npx tsx scripts/ui-flows.ts --set after
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = (process.env.UI_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const args = process.argv.slice(2);
const SET = args.includes("--set") ? args[args.indexOf("--set") + 1] : "after";
const OUT = path.resolve("docs/ui", SET);

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const size of [{ n: "390", w: 390, h: 844 }, { n: "1440", w: 1440, h: 900 }]) {
    const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, colorScheme: "dark", serviceWorkers: "block", reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(`${BASE}/dev/exercises`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add exercise" }).click();
    const search = page.getByRole("textbox", { name: "Search exercises" });
    await search.waitFor();
    await page.screenshot({ path: path.join(OUT, `exercise-picker-open-${size.n}.png`) });
    await search.fill("rdl");
    await page.screenshot({ path: path.join(OUT, `exercise-picker-rdl-${size.n}.png`) });
    await search.fill("benhc");
    await page.screenshot({ path: path.join(OUT, `exercise-picker-typo-${size.n}.png`) });
    await search.fill("sissy squat");
    await page.screenshot({ path: path.join(OUT, `exercise-picker-nomatch-${size.n}.png`) });
    await page.getByRole("button", { name: /^Create/ }).first().click();
    await page.getByText("How is it logged?").waitFor();
    await page.screenshot({ path: path.join(OUT, `exercise-picker-create-${size.n}.png`) });
    await context.close();
    console.log(`exercise flows @${size.n} done`);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
