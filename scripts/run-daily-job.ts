/**
 * Triggers the daily job on a running app (local `npm run dev`, or your deployment) by calling its cron endpoint
 * with CRON_SECRET. The job itself runs inside the app, next to the code it shares with the UI.
 *
 *   npm run job:daily
 *
 * It is safe to run as often as you like: check-ins, risk scores and weekly summary drafts are created once per day or
 * week (a second run finds them already there), reminders and emails go out once, and a missed check-in is marked once.
 *
 * Point it at a deployed site with APP_URL=https://your-site npm run job:daily (otherwise NEXT_PUBLIC_APP_URL is used).
 */
export {};

const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
const secret = process.env.CRON_SECRET;

if (!secret) {
  console.error("CRON_SECRET is not set. Generate one with `openssl rand -hex 32`, put it in .env.local as CRON_SECRET, and restart the app.");
  process.exit(1);
}

let res: Response;
try {
  res = await fetch(`${base}/api/cron/daily`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
} catch {
  console.error(`Could not reach ${base}. Is the app running (npm run dev)? To target a deployed site: APP_URL=https://your-site npm run job:daily`);
  process.exit(1);
}

const text = await res.text();
let body: { ok?: boolean; error?: string; stats?: Record<string, unknown> } = {};
try {
  body = JSON.parse(text);
} catch {
  /* not JSON: print it as it came */
}

if (res.status === 503) {
  console.error("The app has no CRON_SECRET (the job is switched off until it does). Add it to .env.local and RESTART the app, then run this again.");
  process.exit(1);
}
if (res.status === 401) {
  console.error("The app rejected the secret: CRON_SECRET here and in the running app must be the same value.");
  process.exit(1);
}
if (!res.ok || body.ok === false) {
  console.error(`The job failed (${res.status}). Look at the app's server log for "job.daily".`);
  process.exit(1);
}

const s = (body.stats ?? {}) as Record<string, number | string[]>;
const failed = Array.isArray(s.failedSteps) ? s.failedSteps : [];
console.log("Daily job finished.");
console.log(`  check-ins created     ${s.checkInsCreated ?? 0}`);
console.log(`  reminders sent        ${s.remindersSent ?? 0}`);
console.log(`  marked missed         ${s.markedMissed ?? 0}`);
console.log(`  risk scores           ${s.risksScored ?? 0}`);
console.log(`  weekly drafts         ${s.digestsDrafted ?? 0}  (drafted on Mondays and Tuesdays only)`);
console.log(`  milestones found      ${s.milestonesAwarded ?? 0}`);
console.log(`  recap drafts          ${s.recapsDrafted ?? 0}`);
console.log(`  emails sent / skipped ${s.digestsSent ?? 0} / ${s.digestsSkipped ?? 0}`);
console.log(`  videos moved on       ${s.videosSynced ?? 0}`);
console.log(`  video notices/removed ${s.videoNotices ?? 0} / ${s.videosExpired ?? 0}`);
if (failed.length > 0) {
  console.error(`  steps that failed: ${failed.join(", ")} (see the app's server log)`);
  process.exit(1);
}
