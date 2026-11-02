import { expect, test } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);

test("a client logs in on a phone, sees Today, and downloads their own data", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await expect(page).toHaveURL(/\/client$/);
  await expect(page.getByRole("heading", { name: /^Hi Mia/, level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.goto("/client/food");
  await expectNoAxeViolations(page);

  await page.goto("/client/account");
  await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);

  // The export is a real ZIP of this client's data (the request carries the page's cookies).
  const res = await page.request.get("/client/account/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/zip");
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const body = await res.body();
  expect(body.subarray(0, 2).toString()).toBe("PK");
  expect(body.includes(Buffer.from("data.json"))).toBe(true);
});

test("deleting an account needs the email typed back: a wrong address deletes nothing", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/account");
  await page.getByLabel(/^Type .* to confirm$/).fill("someone.else@example.com");
  await page.getByRole("button", { name: "Permanently delete my account" }).click();
  await expect(page.getByText("doesn't match your email address", { exact: false }).first()).toBeVisible();
  // still signed in, still a client
  await page.goto("/client");
  await expect(page.getByRole("heading", { name: /^Hi Mia/, level: 1 })).toBeVisible();
});
