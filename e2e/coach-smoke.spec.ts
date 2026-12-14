import { expect, test } from "@playwright/test";
import { COACH_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);

test("a coach logs in and sees Today, the inbox and their clients, and each screen passes an accessibility scan", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await expect(page).toHaveURL(/\/coach$/);
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
  await expect(page.getByText("Check-ins to review").first()).toBeVisible();
  await expectNoAxeViolations(page);

  await page.goto("/coach/inbox");
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.goto("/coach/clients");
  await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();
  await expect(page.getByText("Mia Thompson").first()).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the menu opens on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await logIn(page, COACH_EMAIL);
  await page.getByRole("button", { name: "Open menu" }).click();
  // The menu holds a second notification bell; it once shared the first one's live channel and crashed the page.
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Notifications/ })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("link", { name: /Inbox/ })).toBeVisible();
});
