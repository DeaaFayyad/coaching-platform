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
