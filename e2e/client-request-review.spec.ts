import { expect, test, type Page } from "@playwright/test";
import { CLIENT_EMAIL, COACH_EMAIL, NEEDS_SEED, PASSWORD, logIn, discardWorkout } from "./helpers";
import { makeMedia } from "./media-fixtures";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(420_000);

// A new title each run, so requests left by an earlier run never get in the way (`npm run e2e:cleanup` removes the "[e2e]" ones).
const TITLE = `[e2e] Review flow ${Date.now().toString(36)}`;
const TITLE_RE = new RegExp(TITLE.replace(/[[\]]/g, "\\$&"));
const card = (page: Page) => page.getByRole("group", { name: new RegExp(`asked: ${TITLE_RE.source}`) });

async function startWorkoutWithBench(page: Page) {
  await page.goto("/client/train");
  await page.getByRole("button", { name: "Start an empty workout" }).click();
  await page.waitForURL(/\/client\/train\/session\//);
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("textbox", { name: "Search exercises" }).fill("bench press");
  await page.getByRole("list", { name: "Exercises" }).getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
  await expect(page.getByLabel(/set 1 weight in kilograms/)).toBeVisible({ timeout: 20_000 });
}
/** Between 9 pm and 7 am the app holds back re-reminders, so this test's phone says it is midday whenever it is run. */
async function atMidday(page: Page) {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { hour: "numeric", hourCycle: "h23", timeZone: "Australia/Sydney" }).format(new Date()));
  await page.clock.setFixedTime(new Date(Date.now() - ((hour - 12 + 24) % 24) * 3_600_000));
}

async function tickSet(page: Page, n: number) {
  if (!(await page.getByLabel(new RegExp(`set ${n} weight in kilograms`)).count())) await page.getByRole("button", { name: /^Add set/ }).first().click();
  await page.getByLabel(new RegExp(`set ${n} weight in kilograms`)).fill("20");
  await page.getByLabel(new RegExp(`set ${n} reps`)).fill("5");
  await page.getByRole("button", { name: new RegExp(`Complete set ${n} of Barbell Bench Press`) }).click();
}

test("a request goes from the coach, through a workout and an uploaded video, to a review and a redo", async ({ page, browser, baseURL }) => {
  const coach = await (await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } })).newPage();

  // 1. The coach asks Mia for a bench form video, to come up when she reaches the exercise.
  await logIn(coach, COACH_EMAIL);
  await coach.goto("/coach/requests");
  await coach.getByRole("button", { name: "New request" }).click();
  const sheet = coach.getByRole("dialog", { name: /Ask for something/ });
  await expect(sheet.getByLabel("Start from a template (optional)")).toBeVisible({ timeout: 30_000 });
  await sheet.getByLabel("Start from a template (optional)").selectOption({ label: "Bench press form video" });
  await sheet.getByLabel("Title").fill(TITLE);
  await sheet.getByLabel("Mia Thompson").check();
  await sheet.getByRole("button", { name: /Send (request|to)/ }).click();
  await expect(coach.getByText("Request sent").first()).toBeVisible({ timeout: 30_000 });

  // 2. Mia, in a workout. The template asks for up to three reminders: when she opens the exercise, then gently after a set. "Later"
  // puts it away; after the third it never comes back, however many sets she does. "Not today" keeps it away for that workout.
  await atMidday(page);
  await logIn(page, CLIENT_EMAIL);
  await startWorkoutWithBench(page);
  await expect(card(page)).toHaveCount(1, { timeout: 20_000 });
  await card(page).getByRole("button", { name: "Later" }).click();
  await expect(card(page)).toHaveCount(0);
  for (const n of [1, 2]) {
    await tickSet(page, n);
    await expect(card(page)).toHaveCount(1, { timeout: 10_000 });
    await card(page).getByRole("button", { name: "Later" }).click();
    await expect(card(page)).toHaveCount(0);
  }
  for (const n of [3, 4]) {
    await tickSet(page, n);
    await page.waitForTimeout(1500);
    await expect(card(page)).toHaveCount(0);
  }
  await discardWorkout(page);

  await startWorkoutWithBench(page);
  await expect(card(page)).toHaveCount(1, { timeout: 20_000 });
  await card(page).getByRole("button", { name: "Not today" }).click();
  await expect(card(page)).toHaveCount(0);
  for (const n of [1, 2]) {
    await tickSet(page, n);
    await page.waitForTimeout(1500);
    await expect(card(page)).toHaveCount(0);
  }
  await discardWorkout(page);

  // 3. She sends a video from her phone's camera (a file stands in for it).
  const { webm } = await makeMedia(page);
  await page.goto("/client/requests");
  const mine = page.locator(`xpath=//p[normalize-space()=${JSON.stringify(TITLE)}]/ancestor::div[.//button[normalize-space()='Record a video']][1]`);
  await mine.getByRole("button", { name: "Record a video" }).click();
  await page.getByLabel("Take a video").setInputFiles({ name: "bench.webm", mimeType: "video/webm", buffer: webm });
  // It goes up in the background (the page refreshes itself when it has; no navigating away meanwhile, which would cut it off).
  const link = page.getByRole("link", { name: TITLE_RE }).first();
  await expect(link).toBeVisible({ timeout: 120_000 });
  await link.click();
  await expect(page.getByRole("heading", { name: "What you sent" })).toBeVisible({ timeout: 60_000 });
  const clientUrl = page.url();

  // 4. The coach opens it, plays the video, and asks for another go with a reason.
  await coach.goto("/coach/requests");
  await coach.getByRole("link", { name: TITLE_RE }).first().click();
  const video = coach.locator("video").first();
  await expect(video).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
  await video.evaluate((v: HTMLVideoElement) => { v.muted = true; return v.play(); });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.2);
  await coach.getByLabel(/^Comment/).fill("Film from the side, with the whole bar in the shot.");
  await coach.getByRole("button", { name: "Please redo" }).click();
  await coach.getByRole("button", { name: "Send redo request" }).click();
  await expect(coach.getByText("Asked for another go").first()).toBeVisible({ timeout: 30_000 });

  // 5. Mia sees the reason, and sends another.
  await page.goto(clientUrl);
  await expect(page.getByText("Your coach would like another go.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Film from the side, with the whole bar in the shot.").first()).toBeVisible();
  await page.getByLabel("Take a video").setInputFiles({ name: "bench2.webm", mimeType: "video/webm", buffer: webm });
  await expect(page.locator('section[aria-labelledby="sent"] article')).toHaveCount(2, { timeout: 120_000 });
  await page.waitForTimeout(5000); // and no third copy turns up
  await expect(page.locator('section[aria-labelledby="sent"] article')).toHaveCount(2);

  // 6. The coach marks it as good, and Mia reads it.
  await coach.reload();
  await expect(coach.getByLabel(/^Comment/)).toBeVisible({ timeout: 30_000 });
  await coach.getByLabel(/^Comment/).fill("That's the one. Thank you.");
  await coach.getByRole("button", { name: "Looks good" }).click();
  await expect(coach.getByText("Marked as looks good").first()).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByText("That's the one. Thank you.")).toBeVisible({ timeout: 30_000 });
  await coach.context().close();
});
