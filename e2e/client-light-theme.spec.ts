import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(300_000);

const SCREENS = ["/client", "/client/train", "/client/food", "/client/log", "/client/chat", "/client/progress", "/client/requests", "/client/journal", "/client/recaps", "/client/account"];

/** Every problem axe finds (contrast and labels among them), as a readable list, for one page. */
async function problems(page: Page, label: string): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id}: ${n.html.slice(0, 110).replace(/\s+/g, " ")}`));
}

for (const scheme of ["light", "dark"] as const) {
  test(`client screens, ${scheme} theme: readable and no accessibility problems`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await logIn(page, CLIENT_EMAIL);
    const found: string[] = [];
    for (const path of SCREENS) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => {});
      const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      expect(dark, `${path} should be ${scheme}`).toBe(scheme === "dark");
      found.push(...(await problems(page, path)));
    }

    // The workout screen and the finish dialog.
    await page.goto("/client/train");
    await page.getByRole("button", { name: "Start an empty workout" }).click();
    await page.waitForURL(/\/client\/train\/session\//);
    await page.getByRole("button", { name: "Add exercise" }).click();
    await page.getByRole("textbox", { name: "Search exercises" }).fill("bench press");
    await page.getByRole("list", { name: "Exercises" }).getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
    await expect(page.getByLabel(/set 1 weight in kilograms/)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    found.push(...(await problems(page, "workout screen")));
    await page.screenshot({ path: `test-results/theme-${scheme}-workout.png`, fullPage: false });
    await page.getByLabel(/set 1 weight in kilograms/).fill("20");
    await page.getByLabel(/set 1 reps/).fill("5");
    await page.getByRole("button", { name: /Complete set 1 of Barbell Bench Press/ }).click();
    await page.waitForTimeout(1500);
    console.log(`${scheme}: ${found.length} problem(s) so far`, found.slice(0, 20));
    await page.getByRole("button", { name: "Finish workout" }).first().click();
    const dialog = page.getByRole("dialog").first();
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    found.push(...(await problems(page, "finish dialog")));
    await page.screenshot({ path: `test-results/theme-${scheme}-finish.png` });
    await page.keyboard.press("Escape");
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Discard workout" }).click();
    await page.waitForURL(/\/client\/train$/);

    expect(found, `problems in the ${scheme} theme`).toEqual([]);
  });
}
