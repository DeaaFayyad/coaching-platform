/**
 * How long the main screens take to show, on a production build. Signs in with the demo accounts and loads coach Today, client Today
 * and an open workout several times each, on two profiles: this computer as it is, and a phone on a middling connection
 * (4x slower processor, 1.6 Mbit/s, 150 ms).  Run against `next start`:
 *
 *   LOAD_BASE_URL=http://localhost:3101 npx tsx --env-file=.env.local scripts/load-times.ts
 *
 * It starts one empty workout for the client and discards it at the end.
 */
import { chromium, devices, type BrowserContext, type Page } from "@playwright/test";

const base = process.env.LOAD_BASE_URL ?? "http://localhost:3101";
const password = process.env.E2E_PASSWORD ?? process.env.SEED_PASSWORD ?? "";
const coachEmail = process.env.E2E_COACH_EMAIL ?? "coach.demo@example.com";
const clientEmail = process.env.E2E_CLIENT_EMAIL ?? "mia.demo@example.com";
const RUNS = 5;

interface Sample {
  ttfb: number;
  fcp: number;
  lcp: number;
  dcl: number;
  load: number;
  kb: number;
}

async function signIn(page: Page, email: string) {
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(coach|client)(\/|$)/);
}

async function measure(page: Page, url: string, ready: () => Promise<unknown>): Promise<Sample> {
  await page.addInitScript(() => {
    (window as unknown as { __lcp: number }).__lcp = 0;
    new PerformanceObserver((l) => {
      const e = l.getEntries().at(-1);
      if (e) (window as unknown as { __lcp: number }).__lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  let bytes = 0;
  page.on("response", async (r) => {
    const len = Number(r.headers()["content-length"] ?? 0);
    bytes += Number.isFinite(len) ? len : 0;
  });
  await page.goto(url, { waitUntil: "load" });
  await ready();
  await page.waitForTimeout(800);
  const t = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    return { ttfb: n.responseStart, fcp, lcp: (window as unknown as { __lcp: number }).__lcp, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd };
  });
  return { ...t, kb: Math.round(bytes / 1024) };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function profile(name: string, make: () => Promise<BrowserContext>, throttle: boolean) {
  console.log(`\n== ${name} ==`);
  const rows: [string, string, () => Promise<unknown>, string][] = [];
  const coachCtx = await make();
  const coach = await coachCtx.newPage();
  await signIn(coach, coachEmail);
  const clientCtx = await make();
  const client = await clientCtx.newPage();
  await signIn(client, clientEmail);

  // an open workout for the client
  await client.goto(`${base}/client/train`);
  await client.getByRole("button", { name: "Start an empty workout" }).click();
  await client.waitForURL(/\/client\/train\/session\//);
  const workoutUrl = client.url();
  await client.getByRole("button", { name: "Add exercise" }).waitFor({ timeout: 30000 });

  const plan: { label: string; page: () => Page; url: string; ready: () => Promise<unknown> }[] = [
    { label: "coach Today", page: () => coach, url: `${base}/coach`, ready: () => coach.getByRole("heading", { name: "Today" }).first().waitFor({ timeout: 60000 }) },
    { label: "client Today", page: () => client, url: `${base}/client`, ready: () => client.locator("main").first().waitFor({ timeout: 60000 }) },
    { label: "workout screen", page: () => client, url: workoutUrl, ready: () => client.getByRole("button", { name: "Add exercise" }).waitFor({ timeout: 60000 }) },
  ];
  for (const p of plan) {
    const samples: Sample[] = [];
    for (let i = 0; i < RUNS + 1; i++) {
      const fresh = await (p.page() === coach ? coachCtx : clientCtx).newPage();
      if (throttle) {
        const cdp = await fresh.context().newCDPSession(fresh);
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      }
      const ready = async () => {
        if (p.label === "coach Today") await fresh.getByRole("heading", { name: "Today" }).first().waitFor({ timeout: 90000 });
        else if (p.label === "workout screen") await fresh.getByRole("button", { name: "Add exercise" }).waitFor({ timeout: 90000 });
        else await fresh.locator("main").first().waitFor({ timeout: 90000 });
      };
      const s = await measure(fresh, p.url, ready);
      await fresh.close();
      if (i > 0) samples.push(s); // the first load of each is a warm-up (a dev-free build still fills caches)
    }
    const m = (k: keyof Sample) => Math.round(median(samples.map((s) => s[k])));
    rows.push([p.label, `TTFB ${m("ttfb")} ms · first paint ${m("fcp")} ms · largest paint ${m("lcp")} ms · loaded ${m("load")} ms · ${m("kb")} KB`, async () => {}, ""]);
    console.log(`${p.label.padEnd(15)} TTFB ${String(m("ttfb")).padStart(5)} ms | FCP ${String(m("fcp")).padStart(5)} ms | LCP ${String(m("lcp")).padStart(5)} ms | load ${String(m("load")).padStart(5)} ms | ${m("kb")} KB (median of ${RUNS})`);
  }
  await client.goto(workoutUrl);
  await client.getByRole("button", { name: "Discard workout" }).click();
  await client.getByRole("alertdialog").getByRole("button", { name: "Discard", exact: true }).click();
  await client.waitForURL(/\/client\/train$/);
  await coachCtx.close();
  await clientCtx.close();
}

async function main() {
  if (!password) throw new Error("SEED_PASSWORD (or E2E_PASSWORD) is needed to sign in.");
  const browser = await chromium.launch();
  await profile("desktop, unthrottled", () => browser.newContext({ viewport: { width: 1440, height: 900 } }), false);
  await profile("phone, 1.6 Mbit/s, 4x slower processor", () => browser.newContext({ ...devices["Pixel 7"] }), true);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
