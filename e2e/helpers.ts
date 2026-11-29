import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** The demo accounts created by `npm run seed`. SEED_PASSWORD is read from .env.local (see playwright.config.ts). */
export const PASSWORD = process.env.E2E_PASSWORD ?? process.env.SEED_PASSWORD ?? "";
export const COACH_EMAIL = process.env.E2E_COACH_EMAIL ?? "coach.demo@example.com";
export const CLIENT_EMAIL = process.env.E2E_CLIENT_EMAIL ?? "mia.demo@example.com";

export const NEEDS_SEED = "Needs the demo data: run `npm run seed` and set SEED_PASSWORD (or E2E_PASSWORD) to the password you chose.";

export async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/(coach|client)(\/|$)/);
}

/** Throws away the open workout through the app's own "Discard this workout?" dialog. */
export async function discardWorkout(page: Page) {
  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.getByRole("alertdialog", { name: "Discard this workout?" }).getByRole("button", { name: "Discard", exact: true }).click();
  await page.waitForURL(/\/client\/train$/);
}

/** Fails with a readable list of what axe found (WCAG 2.0/2.1 A and AA). */
export async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} element${v.nodes.length === 1 ? "" : "s"})`),
    `accessibility problems on ${page.url()}`,
  ).toEqual([]);
}
