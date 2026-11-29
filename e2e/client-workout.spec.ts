import { expect, test, type Page } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, logIn, discardWorkout, expectNoAxeViolations } from "./helpers";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(120_000);

/** An empty workout with Barbell Bench Press added. The workout is thrown away at the end (nothing is finished or saved). */
async function startEmptyWorkoutWithBench(page: Page) {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/train");
  await page.getByRole("button", { name: "Start an empty workout" }).click();
  await page.waitForURL(/\/client\/train\/session\//);
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("textbox", { name: "Search exercises" }).fill("bench press");
  await page.getByRole("list", { name: "Exercises" }).getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
}


test("discarding a workout asks inside the app: Escape and Keep keep it, only Discard throws it away", async ({ page }) => {
  let browserDialogs = 0;
  page.on("dialog", (d) => {
    browserDialogs += 1;
    void d.dismiss();
  });
  await startEmptyWorkoutWithBench(page);
  const workout = page.url();
  const trigger = page.getByRole("button", { name: "Discard workout" });
  const ask = page.getByRole("alertdialog", { name: "Discard this workout?" });
  const keep = ask.getByRole("button", { name: "Keep", exact: true });

  // The way out is focused first, focus cannot leave, and Escape backs out to where you were.
  await trigger.click();
  await expect(keep).toBeFocused();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    expect(await ask.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await expectNoAxeViolations(page);
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await keep.click();
  await expect(ask).toBeHidden();
  expect(page.url()).toBe(workout);
  await expect(page.getByLabel(/set 1 reps/)).toBeVisible();

  await trigger.click();
  await ask.getByRole("button", { name: "Discard", exact: true }).click();
  await page.waitForURL(/\/client\/train$/);
  expect(browserDialogs).toBe(0);
});

test("an exercise added to an empty workout shows last time and PREVIOUS values, and tapping one copies it", async ({ page }) => {
  await startEmptyWorkoutWithBench(page);
  const panel = page.locator("li", { has: page.getByRole("button", { name: /Barbell Bench Press: open exercise details|^Barbell Bench Press/ }) }).first();
  await expect(page.getByText(/Last time:/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("First time logging this one.")).toHaveCount(0);

  // PREVIOUS is filled per set number; tap one to copy it into the boxes.
  const previous = page.getByRole("button", { name: /^Last time: .* Tap to use it for set 1/ });
  await expect(previous).toBeVisible();
  await previous.click();
  await expect(page.getByLabel(/set 1 weight in kilograms/)).not.toHaveValue("");
  await expect(page.getByLabel(/set 1 reps/)).not.toHaveValue("");
  void panel;
  await discardWorkout(page);
});

test("ticking a set heavier than before celebrates straight away, as a brief note that does not block", async ({ page }) => {
  await startEmptyWorkoutWithBench(page);
  await expect(page.getByText(/Last time:/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel(/set 1 weight in kilograms/).fill("400");
  await page.getByLabel(/set 1 reps/).fill("1");
  await page.getByRole("button", { name: /Complete set 1 of Barbell Bench Press/ }).click();
  const banner = page.getByRole("status").filter({ hasText: /personal best/i });
  await expect(banner).toBeVisible();
  // It does not take over the screen: the next set can be filled in while it is up.
  await page.getByLabel(/set 2 weight in kilograms/).fill("40");
  await discardWorkout(page);
});

for (const [name, width, height] of [["phone 390", 390, 844], ["desktop 1440", 1440, 900]] as const) {
  test(`Finish workout never covers a set or the Done column, and the tab bar clears the content (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await startEmptyWorkoutWithBench(page);
    await expect(page.getByText(/Last time:/)).toBeVisible({ timeout: 20_000 });
    const finish = page.getByRole("button", { name: "Finish workout" });
    await finish.scrollIntoViewIfNeeded();
    // The in-page Finish button is part of the flow, not floating over the content.
    expect(await finish.evaluate((el) => getComputedStyle(el.closest("div") ?? el).position !== "fixed" && getComputedStyle(el).position !== "fixed" && getComputedStyle(el).position !== "sticky")).toBe(true);
    // While scrolling through the sets, nothing fixed or sticky at the bottom overlaps a Done button.
    const dones = page.getByRole("button", { name: /^Complete set \d+ of Barbell Bench Press/ });
    const count = await dones.count();
    for (let i = 0; i < count; i++) {
      await dones.nth(i).scrollIntoViewIfNeeded();
      const hit = await dones.nth(i).evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return top === el || el.contains(top);
      });
      expect(hit, `set ${i + 1}'s Done button is covered by something`).toBe(true);
    }
    // At the very bottom, the last thing on the page sits above the tab bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
    const last = await page.getByRole("button", { name: "Discard workout" }).boundingBox();
    expect(nav && last && last.y + last.height <= nav.y + 1).toBe(true);
    await discardWorkout(page);
  });
}
