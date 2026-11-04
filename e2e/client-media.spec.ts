import { expect, test, type Page } from "@playwright/test";
import { CLIENT_EMAIL, NEEDS_SEED, PASSWORD, logIn } from "./helpers";
import { makeMedia } from "./media-fixtures";

test.skip(!PASSWORD, NEEDS_SEED);
test.setTimeout(180_000);

async function startWorkout(page: Page) {
  await logIn(page, CLIENT_EMAIL);
  await page.goto("/client/train");
  await page.getByRole("button", { name: "Start an empty workout" }).click();
  await page.waitForURL(/\/client\/train\/session\//);
  await page.getByRole("button", { name: "Add exercise" }).click();
  await page.getByRole("textbox", { name: "Search exercises" }).fill("bench press");
  await page.getByRole("list", { name: "Exercises" }).getByRole("button", { name: /^Barbell Bench Press/ }).first().click();
  await expect(page.getByLabel(/set 1 weight in kilograms/)).toBeVisible({ timeout: 20_000 });
}

async function discard(page: Page) {
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.waitForURL(/\/client\/train$/);
}

/** The files that really arrived: each one is an "Open ..." thumbnail in the workout's media section. */
const arrived = (page: Page) => page.getByRole("button", { name: /^Open (photo|video)/i });

const uploads = (page: Page) => page.getByRole("list", { name: "Uploads in progress" });

test("a photo and a video attached during a workout upload and leave the queue", async ({ page }) => {
  await startWorkout(page);
  const { jpeg, webm } = await makeMedia(page);
  expect(jpeg.length).toBeGreaterThan(500);
  expect(webm.length).toBeGreaterThan(2000);

  const camera = page.getByLabel("Take a photo or video").first();
  await camera.setInputFiles({ name: "set.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await camera.setInputFiles({ name: "set.webm", mimeType: "video/webm", buffer: webm });
  await expect(page.getByRole("alert").filter({ hasText: /couldn't|too|not/i })).toHaveCount(0);

  // They appear in the queue, then finish: nothing is left in it.
  await expect(uploads(page)).toBeVisible({ timeout: 15_000 });
  await expect(uploads(page)).toHaveCount(0, { timeout: 90_000 });
  await expect(arrived(page)).toHaveCount(2, { timeout: 30_000 });
  await discard(page);
});

test("offline, files wait on the phone and go up by themselves when the connection is back; a failed upload can be retried", async ({ page, context }) => {
  await startWorkout(page);
  const { jpeg } = await makeMedia(page);
  const camera = page.getByLabel("Take a photo or video").first();

  // 1. No connection: the file is kept and the queue says so.
  await context.setOffline(true);
  await camera.setInputFiles({ name: "offline.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByText(/Saved on this phone\. Will upload when you're back online/)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
  await expect(uploads(page)).toHaveCount(0, { timeout: 90_000 });

  // 2. A failing upload shows a retry state, then succeeds once the network is allowed again.
  let block = true;
  await page.route(/\/storage\/v1\/object\/upload\/sign\//, (route) => (block ? route.abort("failed") : route.continue()));
  await camera.setInputFiles({ name: "retry.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await expect(page.getByText(/Will retry|Couldn't upload/)).toBeVisible({ timeout: 30_000 });
  block = false;
  const again = page.getByRole("button", { name: /Try again/ });
  if (await again.count()) await again.first().click();
  await expect(uploads(page)).toHaveCount(0, { timeout: 120_000 });
  await expect(arrived(page)).toHaveCount(2, { timeout: 30_000 });
  await discard(page);
});
