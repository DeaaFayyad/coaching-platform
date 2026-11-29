import { expect, test } from "@playwright/test";
import { COACH_EMAIL, NEEDS_SEED, PASSWORD, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(120_000); // a dev server compiles on first use; the checks below still wait only as long as a person would

/** Every request this suite sends has a title starting "[e2e]", so a clean-up can find and remove exactly those. */
const TAG = "[e2e]";

async function tile(page: import("@playwright/test").Page, label: string) {
  return Number(await page.locator(`p:text-is("${label}") + p`).first().innerText());
}

test("a built-in template sends, links its exercise, and the Requests page updates without a reload", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/requests");
  const before = await tile(page, "Waiting for a client");

  await page.getByRole("button", { name: "New request" }).click();
  const sheet = page.getByRole("dialog", { name: /Ask for something/ });
  await expect(sheet.getByLabel("Start from a template (optional)")).toBeVisible({ timeout: 20_000 });
  await sheet.getByLabel("Start from a template (optional)").selectOption({ label: "Bench press form video" });

  // The exercise is linked from the library, with a note saying so, and the reminder stays "when they reach this exercise".
  await expect(sheet.getByText(/Matched .* to .*Barbell Bench Press/)).toBeVisible();
  await expect(sheet.getByLabel("Remind them")).toHaveValue("at_exercise");

  await sheet.getByLabel("Title").fill(`${TAG} Bench press form video`);
  await sheet.getByLabel("Mia Thompson").check();
  await sheet.getByRole("button", { name: /Send (request|to)/ }).click();

  await expect(page.getByText("Request sent").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Pick an exercise from the list/)).toHaveCount(0);

  // No manual reload: the tile, the list and the nav badge catch up by themselves.
  await expect.poll(() => tile(page, "Waiting for a client"), { timeout: 15_000 }).toBe(before + 1);
  await expect(page.getByRole("link", { name: new RegExp(`${TAG.replace(/[\[\]]/g, "\\$&")} Bench press form video`) }).first()).toBeVisible();
});

test("sending from a template row and from a client's Requests tab also updates the page at once", async ({ page }) => {
  await logIn(page, COACH_EMAIL);

  // 1. The Send button on a template row of the Requests page.
  await page.goto("/coach/requests");
  const before = await tile(page, "Waiting for a client");
  await page.getByRole("listitem").filter({ hasText: "Squat form video" }).getByRole("button", { name: "Send" }).click();
  const sheet = page.getByRole("dialog", { name: /Ask for something/ });
  await expect(sheet.getByLabel("Title")).toHaveValue("Squat form video", { timeout: 20_000 });
  await expect(sheet.getByText(/Barbell Back Squat/).first()).toBeVisible();
  await sheet.getByLabel("Title").fill(`${TAG} Squat form video`);
  await sheet.getByLabel("Mia Thompson").check();
  await sheet.getByRole("button", { name: /Send (request|to)/ }).click();
  await expect(page.getByText("Request sent").first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => tile(page, "Waiting for a client"), { timeout: 15_000 }).toBe(before + 1);

  // 2. From the client's own page, Requests tab.
  await page.goto("/coach/clients");
  await page.getByRole("link", { name: /Mia Thompson/ }).first().click();
  await page.getByRole("navigation", { name: "Client sections" }).getByRole("link", { name: "Requests" }).click();
  await expect(page.getByRole("heading", { name: "Sent to this client" })).toBeVisible();
  const rows = () => page.getByRole("link", { name: new RegExp(`${TAG.replace(/[\[\]]/g, "\\$&")} Pump photo`) });
  await page.getByRole("button", { name: "Request", exact: true }).first().click();
  const sheet2 = page.getByRole("dialog", { name: /Ask for something/ });
  await expect(sheet2.getByLabel("Start from a template (optional)")).toBeVisible({ timeout: 20_000 });
  await sheet2.getByLabel("Start from a template (optional)").selectOption({ label: "Post-workout pump photo" });
  await sheet2.getByLabel("Title").fill(`${TAG} Pump photo`);
  await sheet2.getByRole("button", { name: /Send (request|to)/ }).click();
  await expect(page.getByText("Request sent").first()).toBeVisible({ timeout: 20_000 });
  const t0 = Date.now();
  await expect(rows().first()).toBeVisible({ timeout: 15_000 });
  console.log(`client page list caught up after ${Date.now() - t0} ms`);
});

test("Send on a template row opens the form with that template named in the dropdown", async ({ page }) => {
  await logIn(page, COACH_EMAIL);
  await page.goto("/coach/requests");
  const row = page.getByRole("listitem").filter({ hasText: "Bench press form video" }).filter({ hasText: "Ready-made" });
  await row.getByRole("button", { name: "Send" }).click();
  const sheet = page.getByRole("dialog", { name: /Ask for something/ });
  const dropdown = sheet.getByLabel("Start from a template (optional)");
  await expect(dropdown).toBeVisible({ timeout: 20_000 });
  await expect(dropdown.locator("option:checked")).toHaveText("Bench press form video");
  // Choosing "Blank request" really is blank.
  await dropdown.selectOption({ label: "Blank request" });
  await expect(sheet.getByLabel("Title")).toHaveValue("");
});
