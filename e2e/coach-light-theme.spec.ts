import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { COACH_EMAIL, NEEDS_SEED, PASSWORD, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(600_000);

const SCREENS = ["/coach", "/coach/inbox", "/coach/messages", "/coach/requests", "/coach/ask", "/coach/digests", "/coach/clients", "/coach/engagement", "/coach/programs", "/coach/exercises", "/coach/nutrition", "/coach/forms", "/coach/settings"];

async function problems(page: Page, label: string): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id}: ${n.html.slice(0, 110).replace(/\s+/g, " ")}`));
}

for (const scheme of ["light", "dark"] as const) {
  test(`coach screens, ${scheme} theme: readable and no accessibility problems`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await logIn(page, COACH_EMAIL);
    const found: string[] = [];
    for (const path of SCREENS) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => {});
      const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      expect(dark, `${path} should be ${scheme}`).toBe(scheme === "dark");
      found.push(...(await problems(page, path)));
      if (path === "/coach") await page.screenshot({ path: `test-results/theme-${scheme}-coach-today.png`, fullPage: true });
    }
    // A client's page, each tab.
    await page.goto("/coach/clients");
    await page.getByRole("link", { name: /Mia Thompson/ }).first().click();
    const base = page.url().split("?")[0];
    for (const tab of ["", "?tab=training", "?tab=nutrition", "?tab=progress", "?tab=habits", "?tab=checkins", "?tab=requests"]) {
      await page.goto(base + tab);
      await page.waitForLoadState("networkidle").catch(() => {});
      found.push(...(await problems(page, `client page${tab || " (overview)"}`)));
    }
    expect(found, `problems in the ${scheme} theme`).toEqual([]);
  });
}
