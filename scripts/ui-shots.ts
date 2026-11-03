/**
 * Screenshots and accessibility checks for the main screens, at phone and desktop width, into docs/ui/<set>/.
 *
 *   npm run ui:shots -- --set before                 the dev previews (no database needed)
 *   npm run ui:shots -- --set after --auth           also the signed-in screens (needs `npm run seed` and SEED_PASSWORD)
 *   UI_BASE_URL=http://localhost:3100 npm run ui:shots -- --set after
 *
 * Every page is checked with axe (WCAG 2.0/2.1 A and AA: contrast, labels, names, focus order basics) and the result is written to
 * docs/ui/<set>/axe.json. The dev previews exist only with ENABLE_DEV_PREVIEWS=1 on the server being pointed at.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Page } from "@playwright/test";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string, fallback: string) => (args.includes(`--${name}`) ? (args[args.indexOf(`--${name}`) + 1] ?? fallback) : fallback);

const SET = value("set", "after");
const BASE = (process.env.UI_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const OUT = path.resolve("docs/ui", SET);
const SIZES = [
  { name: "390", width: 390, height: 844 },
  { name: "1440", width: 1440, height: 900 },
] as const;

interface Screen {
  name: string;
  path: string;
  scheme: "dark" | "light";
  /** The width(s) it is meant for; undefined = both. */
  only?: "390" | "1440";
}

/** Screens that need no sign-in: the dev previews with made-up data. */
const PREVIEWS: Screen[] = [
  { name: "coach-today", path: "/dev/dashboard", scheme: "light" },
  { name: "hub-client", path: "/dev/hub?story=steady&viewer=client", scheme: "dark" },
  { name: "hub-client-comeback", path: "/dev/hub?story=comeback&viewer=client", scheme: "dark" },
  { name: "hub-coach", path: "/dev/hub?story=plateau&viewer=coach", scheme: "light" },
  { name: "honest-today", path: "/dev/honest?view=today", scheme: "dark" },
  { name: "honest-log", path: "/dev/honest?view=log", scheme: "dark" },
  { name: "honest-journal", path: "/dev/honest?view=journal", scheme: "dark" },
  { name: "honest-support", path: "/dev/honest?view=support", scheme: "dark" },
  { name: "honest-coach-notes", path: "/dev/honest?view=coach", scheme: "light" },
  { name: "honest-recap", path: "/dev/honest?view=recap", scheme: "dark" },
  { name: "exercise-library", path: "/dev/exercises", scheme: "dark" },
  { name: "workout-logger", path: "/dev/workout?view=logger", scheme: "dark", only: "390" },
  { name: "workout-summary", path: "/dev/workout?view=summary", scheme: "dark" },
  { name: "workout-records", path: "/dev/workout?view=records", scheme: "dark" },
  { name: "workout-calendar", path: "/dev/workout?view=calendar", scheme: "dark" },
  { name: "requests-coach", path: "/dev/requests?view=coach", scheme: "light" },
  { name: "requests-form", path: "/dev/requests?view=form", scheme: "light" },
  { name: "requests-client", path: "/dev/requests?view=client", scheme: "dark", only: "390" },
  { name: "requests-workout", path: "/dev/requests?view=workout", scheme: "dark", only: "390" },
  { name: "training-calendar", path: "/dev/calendar", scheme: "light" },
  { name: "training-calendar-dark", path: "/dev/calendar", scheme: "dark" },
  { name: "client-today", path: "/dev/today?state=start", scheme: "dark" },
  { name: "client-today-light", path: "/dev/today?state=log", scheme: "light" },
  { name: "coach-client-page", path: "/dev/client-page", scheme: "light" },
  { name: "coach-clients-table", path: "/dev/clients", scheme: "light" },
  { name: "design-system", path: "/dev/design", scheme: "light" },
  { name: "design-system-dark", path: "/dev/design", scheme: "dark" },
];

/** Signed-in screens: the demo coach and Mia. Needs the seed. */
const COACH_SCREENS: Screen[] = ["/coach", "/coach/inbox", "/coach/messages", "/coach/clients", "/coach/engagement", "/coach/exercises", "/coach/programs", "/coach/nutrition/foods", "/coach/forms", "/coach/settings"].map((p) => ({ name: `coach-${p.replace(/^\/coach\/?/, "") || "today"}`.replace(/\//g, "-"), path: p, scheme: "light" as const }));
const CLIENT_SCREENS: Screen[] = ["/client", "/client/train", "/client/food", "/client/progress", "/client/chat", "/client/log", "/client/journal", "/client/check-in", "/client/account"].map((p) => ({ name: `client-${p.replace(/^\/client\/?/, "") || "today"}`.replace(/\//g, "-"), path: p, scheme: "dark" as const }));

async function logIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(process.env.SEED_PASSWORD ?? "");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(coach|client)(\/|$)/);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const report: { screen: string; size: string; violations: { id: string; impact: string | null | undefined; nodes: number }[] }[] = [];

  const shoot = async (screens: Screen[], sign?: { email: string }) => {
    for (const size of SIZES) {
      // One fresh context per size and sign-in, so cookies and the stored theme never leak between runs.
      for (const scheme of ["dark", "light"] as const) {
        const todo = screens.filter((s) => s.scheme === scheme && (!s.only || s.only === size.name));
        if (todo.length === 0) continue;
        const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, colorScheme: scheme, serviceWorkers: "block", reducedMotion: "reduce", deviceScaleFactor: 1 });
        const page = await context.newPage();
        if (sign) await logIn(page, sign.email);
        for (const screen of todo) {
          try {
            const res = await page.goto(`${BASE}${screen.path}`, { waitUntil: "networkidle" });
            if (!res || res.status() >= 400) {
              console.warn(`  skipped ${screen.name} (${res?.status() ?? "no response"})`);
              continue;
            }
            await page.waitForTimeout(400);
            await page.screenshot({ path: path.join(OUT, `${screen.name}-${size.name}.png`), fullPage: true });
            const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
            report.push({ screen: screen.name, size: size.name, violations: axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })) });
            console.log(`  ${screen.name} @${size.name}: ${axe.violations.length === 0 ? "no axe problems" : axe.violations.map((v) => `${v.id}(${v.nodes.length})`).join(", ")}`);
          } catch (e) {
            console.warn(`  failed ${screen.name} @${size.name}: ${(e as Error).message.split("\n")[0]}`);
          }
        }
        await context.close();
      }
    }
  };

  console.log(`Previews, ${BASE} -> ${OUT}`);
  await shoot(PREVIEWS);
  if (flag("auth")) {
    if (!process.env.SEED_PASSWORD) throw new Error("--auth needs SEED_PASSWORD (the demo password from `npm run seed`) in .env.local");
    console.log("Coach screens");
    await shoot(COACH_SCREENS, { email: "coach.demo@example.com" });
    console.log("Client screens");
    await shoot(CLIENT_SCREENS, { email: "mia.demo@example.com" });
  }
  writeFileSync(path.join(OUT, "axe.json"), `${JSON.stringify(report, null, 2)}\n`);
  await browser.close();
  const bad = report.filter((r) => r.violations.length > 0).length;
  console.log(`\n${report.length} pages checked, ${bad} with accessibility problems. Screenshots and axe.json are in ${path.relative(process.cwd(), OUT)}/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
