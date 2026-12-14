/**
 * The portfolio pictures in docs/screenshots: the demo coach at 1440 px and the demo client at 390 px.
 *
 *   npm run seed            (once) and npm run seed:refresh, so the demo looks like this week
 *   npm run screenshots     reads SEED_PASSWORD (or E2E_PASSWORD) and the Supabase settings from .env.local
 *
 * It builds the app and serves its own copy on port 3107 with the stand-in AI and video providers, so nothing is sent to an
 * outside service. SCREENSHOT_BASE_URL points it at a server you started yourself instead (it must use the same stand-ins).
 *
 * It adds sample requests and a sample video review, removes them again, and stops without saving a picture if a screen
 * shows an email address that is not @example.com, something shaped like a key, or a client the seed did not make.
 *
 *   npm run record          the same app and sample data, left running for your own screen recording until Ctrl+C
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/db/types";
import { createDiskStore } from "../src/lib/video/mock-store";
import { removeSampleRequests, seedSampleRequests } from "./demo/sample-requests";
import { removeSampleVideo, seedSampleVideo } from "./demo/sample-video";

const PORT = 3107;
const BASE = (process.env.SCREENSHOT_BASE_URL ?? `http://localhost:${PORT}`).replace(/\/+$/, "");
const OUT = path.resolve("docs/screenshots");
const SERVE_ONLY = process.argv.includes("--serve");
const PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD || "";
const COACH_EMAIL = process.env.E2E_COACH_EMAIL || "coach.demo@example.com";
const CLIENT_EMAIL = process.env.E2E_CLIENT_EMAIL || "mia.demo@example.com";

const SERVER_ENV = { ...process.env, AI_PROVIDER: "mock", VIDEO_PROVIDER: "mock", STT_PROVIDER: "mock", RESEND_API_KEY: "", DEMO_MODE: "", NEXT_PUBLIC_APP_URL: BASE, NEXT_PUBLIC_SHOW_FOOD_DB_BANNER_TO_CLIENTS: "0" };

const must = <T>(what: string, value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error(`${what} was not found. Has \`npm run seed\` been run?`);
  return value;
};

async function startServer(): Promise<ChildProcess | null> {
  if (process.env.SCREENSHOT_BASE_URL) return null;
  const next = path.resolve("node_modules/next/dist/bin/next");
  console.log("Building ...");
  if (spawnSync(process.execPath, [next, "build"], { env: SERVER_ENV, stdio: ["ignore", "ignore", "inherit"] }).status !== 0) throw new Error("The build failed.");
  const server = spawn(process.execPath, [next, "start", "-p", String(PORT)], { env: SERVER_ENV, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error(`The server stopped at once. Is port ${PORT} in use?`);
    if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) return server;
    await new Promise((done) => setTimeout(done, 1000));
  }
  server.kill();
  throw new Error("The server did not answer within a minute.");
}

/** Nothing real may end up in a picture. */
async function assertSafe(page: Page, name: string): Promise<void> {
  const text = await page.locator("body").innerText();
  const inputs = await page.locator("input, textarea").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join(" "));
  const all = `${text} ${inputs}`;
  const foreign = (all.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []).filter((e) => !e.toLowerCase().endsWith("@example.com"));
  if (foreign.length) throw new Error(`${name}: the screen shows ${foreign.length} email address(es) that are not @example.com. No picture saved.`);
  if (/eyJ[A-Za-z0-9_-]{20,}\.|sk-[A-Za-z0-9_-]{20,}|service_role|BEGIN [A-Z ]*PRIVATE KEY/.test(all)) throw new Error(`${name}: the screen shows something shaped like a key. No picture saved.`);
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(600);
  await assertSafe(page, name);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), animations: "disabled", caret: "hide" });
  console.log(`  ${name}.png`);
}

async function signedIn(browser: Browser, email: string, size: { width: number; height: number }, scale: number, scheme: "light" | "dark"): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: BASE, viewport: size, deviceScaleFactor: scale, colorScheme: scheme, reducedMotion: "reduce", serviceWorkers: "block", locale: "en-AU", timezoneId: "Australia/Sydney" });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(coach|client)(\/|$)/);
  return { context, page };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || !PASSWORD) throw new Error("Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SEED_PASSWORD (or E2E_PASSWORD) in .env.local.");
  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const coach = must("The demo coach", (await admin.from("profiles").select("id").eq("email", COACH_EMAIL).maybeSingle()).data);
  const clients = must("The demo clients", (await admin.from("clients").select("id, email, full_name").eq("coach_id", coach.id)).data);
  const strangers = clients.filter((c) => !c.email?.toLowerCase().endsWith("@example.com"));
  if (strangers.length) throw new Error(`The demo coach has ${strangers.length} client(s) without an @example.com address, who would appear in the pictures. Remove them or use a clean project.`);
  const mia = must("The demo client", clients.find((c) => c.email === CLIENT_EMAIL));
  const briefFor = must("A second demo client", clients.find((c) => c.email?.startsWith("liam.demo@")));

  mkdirSync(OUT, { recursive: true });
  const store = createDiskStore(process.env.VIDEO_MOCK_DIR || path.resolve(".video-mock"));
  const startedAt = new Date().toISOString();
  const server = await startServer();
  let browser: Browser | undefined;
  try {
    await seedSampleRequests(admin);
    const videoId = await seedSampleVideo(admin, store);
    if (SERVE_ONLY) {
      console.log(`\nReady to record at ${BASE}`);
      console.log(`Sign in as ${COACH_EMAIL} or ${CLIENT_EMAIL} with your seed password. AI and video are stand-ins.`);
      console.log("Press Ctrl+C here when you have finished: the sample data is then removed.");
      // "on", not "once": Ctrl+C reaches this process twice (from the terminal and again from tsx), and an unheard second
      // signal would kill it half way through tidying up.
      await new Promise((stop) => {
        for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, stop);
      });
      console.log("\nTidying up ...");
      return;
    }
    // Google Chrome plays the sample video; Playwright's own Chromium has no H.264.
    browser = await chromium.launch({ channel: "chrome" }).catch(() => {
      console.warn("Google Chrome was not found, so the video picture will have an empty player.");
      return chromium.launch();
    });

    console.log("Coach, 1440 px");
    const desk = await signedIn(browser, COACH_EMAIL, { width: 1440, height: 900 }, 1, "light");
    await desk.page.goto("/coach");
    await desk.page.getByRole("heading", { name: "Today", level: 1 }).waitFor();
    // Start below the safety flags: they quote a (made-up) client in distress, which is no way to open a portfolio.
    const summaries = desk.page.getByText(/weekly summar/).first();
    if (await summaries.count()) await summaries.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 34));
    await shoot(desk.page, "coach-today");

    await desk.page.goto(`/coach/inbox?filter=all&client=${briefFor.id}`);
    await desk.page.getByText("Brief", { exact: true }).first().waitFor();
    await desk.page.getByText("Writing a brief…").waitFor({ state: "detached", timeout: 30_000 }).catch(() => undefined);
    await shoot(desk.page, "coach-inbox-brief");

    await desk.page.goto(`/coach/clients/${mia.id}`);
    await desk.page.getByRole("heading", { name: mia.full_name, level: 1 }).waitFor();
    await shoot(desk.page, "coach-client-progress");

    await desk.page.goto("/coach/requests");
    await desk.page.getByRole("heading", { level: 1 }).waitFor();
    await shoot(desk.page, "coach-requests");

    await desk.page.goto(`/coach/clients/${mia.id}?tab=training`);
    await desk.page.getByRole("region", { name: "Training calendar" }).waitFor();
    await shoot(desk.page, "coach-training-calendar");
    await desk.context.close();

    console.log("Client, 390 px");
    const phone = await signedIn(browser, CLIENT_EMAIL, { width: 390, height: 844 }, 2, "dark");
    await phone.page.goto("/client");
    await phone.page.getByRole("heading", { level: 1 }).waitFor();
    await shoot(phone.page, "client-today");

    await phone.page.goto("/client/progress");
    await phone.page.getByRole("heading", { level: 1 }).waitFor();
    await shoot(phone.page, "client-progress");

    // Taller than a phone for this one, so both answers to "Who can read this?" are in the picture.
    await phone.page.setViewportSize({ width: 390, height: 1120 });
    await phone.page.goto("/client/journal");
    await phone.page.getByRole("heading", { level: 1 }).waitFor();
    await shoot(phone.page, "client-journal");
    await phone.page.setViewportSize({ width: 390, height: 844 });

    await phone.page.goto(`/client/reviews/${videoId}`);
    await phone.page.locator("video").first().waitFor();
    await phone.page.getByRole("button", { name: "Captions" }).click().catch(() => undefined);
    // Start inside the second chapter, play until the chart is drawn, then hold it there.
    await phone.page.locator("video").first().evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      if (v.readyState < 1) await new Promise((done) => v.addEventListener("loadedmetadata", done, { once: true }));
      v.currentTime = 16;
      await v.play().catch(() => undefined);
    });
    await phone.page.waitForTimeout(6000);
    await phone.page.locator("video").first().evaluate((v: HTMLVideoElement) => v.pause());
    await phone.page.evaluate(() => window.scrollTo(0, 0));
    await shoot(phone.page, "client-video-review");

    // Last, because it starts a workout, which is thrown away again straight after the picture.
    await phone.page.goto("/client/train");
    if (await phone.page.getByRole("button", { name: "Discard workout" }).count()) throw new Error("The demo client already has a workout open. Finish or discard it first.");
    await phone.page.goto("/client");
    const planned = phone.page.getByRole("button", { name: "Start workout" });
    if (await planned.count()) {
      await planned.first().click();
    } else {
      // A rest day: an empty workout with one exercise.
      await phone.page.goto("/client/train");
      await phone.page.getByRole("button", { name: "Start an empty workout" }).click();
      await phone.page.getByRole("button", { name: "Add exercise" }).click();
      await phone.page.getByRole("textbox", { name: "Search exercises" }).fill("bench press");
      await phone.page.getByRole("list", { name: "Exercises" }).getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
    }
    await phone.page.getByRole("button", { name: "Discard workout" }).waitFor({ state: "attached" });
    try {
      await phone.page.getByRole("button", { name: "Skip", exact: true }).click({ timeout: 3000 }).catch(() => undefined);
      await phone.page.getByText("Looking up last time").first().waitFor({ state: "detached", timeout: 20_000 }).catch(() => undefined);
      await phone.page.evaluate(() => window.scrollTo(0, 0));
      await shoot(phone.page, "client-workout");
    } finally {
      await phone.page.getByRole("button", { name: "Discard workout" }).click();
      await phone.page.getByRole("alertdialog", { name: "Discard this workout?" }).getByRole("button", { name: "Discard", exact: true }).click();
      await phone.page.waitForURL(/\/client\/train$/);
    }
    await phone.context.close();
    console.log(`Saved to ${OUT}. Look at every picture before publishing it.`);
  } finally {
    await browser?.close();
    server?.kill();
    // Put the demo back as it was: the sample video, and the stand-in's brief (your own run would otherwise show it).
    await removeSampleVideo(admin, store).catch((e: Error) => console.warn(`Could not remove the sample video: ${e.message}`));
    await removeSampleRequests(admin).catch((e: Error) => console.warn(e.message));
    await admin.from("ai_insights").delete().eq("coach_id", coach.id).eq("model", "mock").gte("created_at", startedAt);
    if (SERVE_ONLY) console.log("Sample data removed.");
  }
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
