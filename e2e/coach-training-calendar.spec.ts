import { expect, test } from "@playwright/test";
import { COACH_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(120_000);

test("the client's Training tab is a calendar: weeks, heat map, a move that saves and is put back", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/clients");
  await page.getByRole("link", { name: /Mia Thompson/ }).first().click();

  await page.getByRole("navigation", { name: "Client sections" }).getByRole("link", { name: "Training" }).click();

  const cal = page.getByRole("region", { name: "Training calendar" });
  await expect(cal).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Edit program" })).toBeVisible();
  await expect(cal.getByText("Sets per muscle group this week").first()).toBeVisible();

  // 1, 2 and 4 weeks.
  for (const [label, weeks] of [["1 week", 1], ["4 weeks", 4], ["2 weeks", 2]] as const) {
    await cal.getByRole("radio", { name: label }).click();
    await expect(cal.getByRole("article").first()).toBeVisible();
    expect(await cal.getByRole("article").count()).toBeLessThanOrEqual(weeks);
  }

  // A move through the day's menu is saved and survives a reload; it is always put back so the demo data is as it was.
  const firstWeek = (r: import("@playwright/test").Page) => r.getByRole("region", { name: "Training calendar" }).getByRole("article").first();
  const order = () => firstWeek(page).getByRole("button", { name: /^Move / }).evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")!.replace(/^Move /, "")));
  const original = await order();
  const name = original[0];
  try {
    await firstWeek(page).getByRole("button", { name: `Move ${name}` }).click();
    await page.getByRole("menuitem", { name: "Later in this week" }).click();
    await expect(page.getByText("Moved").first()).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(firstWeek(page)).toBeVisible({ timeout: 30_000 });
    expect(await order()).toEqual([original[1], original[0], ...original.slice(2)]);
  } finally {
    const now = await order();
    if (now[0] !== original[0]) {
      await firstWeek(page).getByRole("button", { name: `Move ${name}` }).click();
      await page.getByRole("menuitem", { name: "Earlier in this week" }).click();
      await expect(page.getByText("Moved").first()).toBeVisible({ timeout: 20_000 });
    }
  }
  const again = page.getByRole("region", { name: "Training calendar" });

  // Quick edit opens, and the full editor link is there.
  await again.getByRole("button", { name: /Open this day to edit it/ }).first().click();
  const sheet = page.getByRole("dialog", { name: "Quick edit" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Open the full editor" })).toBeVisible();
  await sheet.press("Escape");
  await expectNoAxeViolations(page);
});

for (const scheme of ["light", "dark"] as const) {
  test(`the calendar and its heat map pass the contrast check in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await logIn(page, COACH_EMAIL);
    await page.goto("/coach/clients");
    await page.getByRole("link", { name: /Mia Thompson/ }).first().click();
    await page.getByRole("navigation", { name: "Client sections" }).getByRole("link", { name: "Training" }).click();
    await page.getByRole("region", { name: "Training calendar" }).waitFor({ timeout: 30_000 });
    await expectNoAxeViolations(page);
  });
}
