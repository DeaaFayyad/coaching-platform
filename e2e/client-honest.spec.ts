import { expect, test, type Page } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

/**
 * Picks a "Who can read this?" option the way a person does: by tapping its card. The card's label stretches over the radio, so a
 * click aimed at the radio itself lands on the label (or, at the edge of the screen, on the sticky header or the tab bar). The card
 * is brought to the middle of the screen first.
 */
async function choose(page: Page, name: string) {
  const radio = page.getByLabel(name);
  await radio.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.locator(`label[for="${await radio.getAttribute("id")}"]`).click();
  await expect(radio).toBeChecked();
}

test.skip(!PASSWORD, NEEDS_SEED);

/** Words that would be shaming on a screen a client reads about their own progress. */
const SHAMING = /\b(?:you failed|broke your streak|lost your streak|streak (?:is )?(?:gone|broken)|lazy|disappointed|make up for)\b/i;

test("the progress hub shows a client their own journey, kindly, and passes an accessibility scan", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/progress");
  await expect(page.getByRole("heading", { name: /^Week \d+ with/ })).toBeVisible();
  await expect(page.getByText("Then and now").first()).toBeVisible();
  await expect(page.getByText("The journey").first()).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(SHAMING);
  await expectNoAxeViolations(page);
});

test("a client logs an off day in ten seconds, and nothing on Today penalises it", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/log");
  await expect(page.getByRole("heading", { name: "How did today go?", level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole("radiogroup", { name: "How training went" }).getByRole("radio", { name: "Off day" }).click();
  await page.getByRole("radiogroup", { name: "How eating went" }).getByRole("radio", { name: "Mostly on plan" }).click();
  await page.getByRole("button", { name: "Stress" }).click();
  await choose(page, "Just for me");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Logged. Thanks for being straight about it.")).toBeVisible();

  await page.goto("/client");
  await expect(page.getByText("You've logged today")).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(SHAMING);
});

test("a note can be shared with the coach (sealed) or kept just for me, and can be deleted", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/journal");
  await expect(page.getByRole("heading", { name: "Notes for my coach", level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);

  const text = `Smoke test note ${Date.now()}`;
  await page.getByLabel("What's on your mind?").fill(text);
  await choose(page, "Just for me");
  await page.getByRole("button", { name: "Save note" }).click();
  const entry = page.getByRole("listitem").filter({ hasText: text });
  await expect(entry).toBeVisible();
  await expect(entry.getByText("Just for me")).toBeVisible();

  await entry.getByRole("button", { name: "Delete" }).click();
  await entry.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText(text)).toHaveCount(0);
});

test("'I need help now' shows the real numbers before anything is sent", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client");
  await page.getByRole("button", { name: "I need help now" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Lifeline: 13 11 14")).toBeVisible();
  await expect(dialog.getByText("Emergency: 000")).toBeVisible();
  await expect(dialog.getByText(/not a crisis service/i)).toBeVisible();
  await page.keyboard.press("Escape"); // nothing is sent in this test
});

test("the account page says plainly who can read what, and what happens if a client tells us something hard", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/account");
  await expect(page.getByText("Notes, logs and support")).toBeVisible();
  await expect(page.getByText(/Just for me.*can't be read by your coach/)).toBeVisible();
  await expect(page.getByText(/Lifeline 13 11 14/)).toBeVisible();
  await expectNoAxeViolations(page);
});

test("the check-in opens with the client's own week", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/check-in");
  // Only when a check-in is waiting; otherwise the page says they are all caught up.
  const waiting = await page.getByText("Your week so far").count();
  if (waiting > 0) {
    await expect(page.getByText(/Training: \d+ of \d+ planned sessions so far\./).or(page.getByText(/Food: logged on/))).toBeVisible();
    await expect(page.getByLabel(/Was there a meal, day or session that didn't go to plan\?/).or(page.getByText(/didn't go to plan/)).first()).toBeVisible();
  } else {
    await expect(page.getByText(/all caught up|Check-in/).first()).toBeVisible();
  }
  await expectNoAxeViolations(page);
});

test("recaps: the list loads, and an empty or full list passes an accessibility scan", async ({ page }) => {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/recaps");
  await expect(page.getByRole("heading", { name: "My recaps", level: 1 })).toBeVisible();
  const first = page.getByRole("link", { name: /-day recap/ }).first();
  if ((await first.count()) > 0) {
    await first.click();
    await expect(page.getByRole("heading", { name: /Your \d+-day recap/, level: 1 })).toBeVisible();
    // Photos and body weight are off until the client turns them on.
    for (const label of [/before and after photos/i, /body weight/i]) {
      const box = page.getByLabel(label);
      if ((await box.count()) > 0) await expect(box).not.toBeChecked();
    }
    await expect(page.getByRole("button", { name: "Save for my feed" })).toBeVisible();
  }
  await expectNoAxeViolations(page);
});
