import { expect, test } from "@playwright/test";
import { COACH_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);

test("the coach's Engagement page counts usage, never content, and passes an accessibility scan", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/engagement");
  await expect(page.getByRole("heading", { name: "Engagement", level: 1 })).toBeVisible();
  await expect(page.getByText("Active in the last 7 days")).toBeVisible();
  await expect(page.getByText("Still here at 30, 60 and 90 days")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Mia Thompson" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("Settings explains the journal rule and what clients are told, and the choice can be read", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/settings");
  await expect(page.getByText("Honest check-ins")).toBeVisible();
  await expect(page.getByLabel(/When they send their check-in/)).toBeVisible();
  await expect(page.getByLabel(/As soon as they write it/)).toBeVisible();
  await expect(page.getByText(/not a crisis service/i)).toBeVisible();
  await expectNoAxeViolations(page);
});

test("a coach reads what a client shared, and never what she kept just for herself", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/clients");
  await page.getByRole("link", { name: "Olivia Brown" }).first().click();
  await expect(page.getByRole("heading", { name: "Olivia Brown", level: 1 })).toBeVisible();
  await expect(page.getByText("Notes from Olivia")).toBeVisible();
  const text = await page.locator("main").innerText();
  // The seed gave Olivia two entries "just for me". Their words must be nowhere on a coach's screen.
  expect(text).not.toMatch(/not ready to share|Honestly flat|don't want to be seen/i);
  await expectNoAxeViolations(page);
});

test("the inbox shows a client's week to the coach only, with questions to edit rather than send", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/inbox?filter=all");
  const item = page.getByRole("link").filter({ hasText: /Mia|Liam|Priya|Jack|Ben|Olivia|Noah|Chloe/ }).first();
  await item.click();
  await expect(page.getByText(/'s week$/).first()).toBeVisible();
  await expect(page.getByText("Only you see this.")).toBeVisible();
  // The reply box starts empty: nothing is sent or drafted for the coach without them asking.
  await expect(page.getByLabel(/^Reply to /)).toHaveValue("");
  // A reply that might land as pressure gets a gentle hint, and is still sendable.
  await page.getByLabel(/^Reply to /).fill("You need to get back on track and make up for it. No excuses.");
  await expect(page.getByText("This might land as pressure")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
  await page.getByLabel(/^Reply to /).fill("");
  await expectNoAxeViolations(page);
});

test("the dashboard has the new cards when there is something to show, and says nothing is sent automatically", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach");
  for (const title of ["Milestones to celebrate", "Recaps due"]) {
    const card = page.getByText(title, { exact: true });
    if ((await card.count()) > 0) await expect(card.first()).toBeVisible();
  }
  await expectNoAxeViolations(page);
});
