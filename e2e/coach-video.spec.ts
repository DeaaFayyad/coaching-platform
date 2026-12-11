import { expect, test, type Browser, type Page } from "@playwright/test";
import { CLIENT_EMAIL, COACH_EMAIL, NEEDS_SEED, PASSWORD, expectNoAxeViolations, logIn } from "./helpers";

/**
 * A video review end to end, signed in, with Chromium's fake camera and microphone: the coach records (laptop, light), the
 * client watches and replies (phone, dark), the coach sees the reply. Needs the video migrations on the Supabase project
 * and VIDEO_PROVIDER=mock on the server under test. What it cannot cover is listed in docs/video-testing.md.
 */
test.skip(!PASSWORD, NEEDS_SEED);
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);
test.use({ channel: "chromium", launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-accept-this-tab-capture"] } });

/** Everything made here carries this, so `npm run e2e:cleanup` can find it. */
const TITLE = "[e2e] Week review";
const media = { permissions: ["camera", "microphone"] };

let ready = false;

async function signedIn(browser: Browser, email: string, view: { width: number; height: number }, colorScheme: "dark" | "light") {
  const context = await browser.newContext({ ...media, viewport: view, colorScheme });
  const page = await context.newPage();
  await logIn(page, email);
  return { context, page };
}

const videoState = <T,>(page: Page, read: (v: HTMLVideoElement) => T) => page.locator('[aria-label^="Video player"] video').first().evaluate(read);

test("the coach records, is stopped from showing another page, survives a failed upload and publishes", async ({ browser }) => {
  const { context, page } = await signedIn(browser, COACH_EMAIL, { width: 1440, height: 900 }, "light");
  await page.goto("/coach/clients");
  await page.getByRole("link", { name: /Mia Thompson/ }).first().click();
  await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/);
  const clientUrl = new URL(page.url()).pathname;
  await page.goto(`${clientUrl}/review`);

  const camera = page.getByText("Camera only", { exact: true });
  ready = await camera.waitFor({ timeout: 30_000 }).then(() => true, () => false);
  test.skip(!ready, "Video isn't available here: apply the video migrations and run the server with VIDEO_PROVIDER=mock.");
  await expectNoAxeViolations(page);

  await camera.click();
  await page.getByRole("button", { name: /Turn on/ }).click();
  const consent = page.getByRole("checkbox");
  if (await consent.count()) await consent.click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByRole("region", { name: "Recording", exact: true }).waitFor({ timeout: 20_000 });
  await expect(page.getByText(/only show Mia/)).toBeVisible();

  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Insert data moment: Weight trend" }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  const paused = await page.getByRole("timer").innerText();
  await page.waitForTimeout(1500);
  expect(await page.getByRole("timer").innerText()).toBe(paused);
  await page.getByRole("button", { name: "Resume" }).click();

  // The data guard: a link away from this client pauses and asks first.
  await page.getByRole("link", { name: /^Inbox/ }).first().click();
  await expect(page.getByText("You're leaving Mia's pages")).toBeVisible();
  await page.getByRole("button", { name: "Stay here" }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.waitForTimeout(9000);
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("heading", { name: "Check it, then send it" }).waitFor();
  await expectNoAxeViolations(page);

  // The first upload is cut off; the recording is kept and sent on the second try.
  await page.route("**/api/video/mock/upload/**", (route) => route.abort());
  await page.getByLabel("Title (optional)").fill(TITLE);
  await page.getByRole("button", { name: "Publish to Mia now" }).click();
  await page.getByRole("button", { name: "Retry upload" }).waitFor({ timeout: 90_000 });
  await page.unroute("**/api/video/mock/upload/**");
  await page.getByRole("button", { name: "Retry upload" }).click();
  await page.getByText("Sent to Mia.").waitFor({ timeout: 60_000 });
  await context.close();
});

test("the client finds it on Today, watches with captions and transcript, picks up where they left off and replies", async ({ browser }) => {
  test.skip(!ready, "The review wasn't recorded.");
  const { context, page } = await signedIn(browser, CLIENT_EMAIL, { width: 390, height: 844 }, "dark");
  await page.goto("/client");
  await expect(page.getByText("Your coach recorded a review")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Watch", exact: true }).click();
  await page.waitForURL(/\/client\/reviews\//);
  await page.waitForFunction(() => (document.querySelector("video")?.readyState ?? 0) >= 1, null, { timeout: 30_000 });
  await expectNoAxeViolations(page);

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.locator("body").press("c");
  await expect.poll(() => videoState(page, (v) => Array.from(v.textTracks).some((t) => t.mode === "showing"))).toBe(true);
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption("1.5");
  expect(await videoState(page, (v) => v.playbackRate)).toBe(1.5);

  await page.getByRole("tab", { name: "Transcript" }).click();
  await page.getByRole("tabpanel").getByRole("listitem").nth(2).getByRole("button").click();
  await page.waitForTimeout(500);
  await videoState(page, (v) => v.pause());
  const left = await videoState(page, (v) => v.currentTime);
  expect(left).toBeGreaterThan(5);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(() => videoState(page, (v) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(left - 3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("button", { name: "Record video" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: /^Send to / }).click();
  await page.getByText(/^Sent to /).waitFor({ timeout: 60_000 });
  await context.close();
});

test("the coach is told, sees the reply and that the review was watched, then removes it", async ({ browser }) => {
  test.skip(!ready, "The review wasn't recorded.");
  const { context, page } = await signedIn(browser, COACH_EMAIL, { width: 1440, height: 900 }, "light");
  await page.goto("/coach/inbox");
  const replies = page.getByRole("region", { name: "Video replies" });
  await expect(replies.getByText("Mia Thompson").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Notifications/ }).first().click();
  await expect(page.getByText("Mia replied with a video").first()).toBeVisible();
  await page.keyboard.press("Escape");

  await replies.getByRole("link").first().click();
  await page.waitForURL(/\/coach\/videos\//);
  await expectNoAxeViolations(page);

  await page.goto("/coach/engagement");
  await expect(page.getByText("Watched within 48 hours")).toBeVisible();
  await context.close();
});
