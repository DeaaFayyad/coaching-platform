/**
 * Triggers the daily job on a running app (local `npm run dev`, or your deployment) by calling its cron endpoint
 * with CRON_SECRET. The job itself runs inside the app, next to the code it shares with the UI.
 *
 *   npm run jobs:daily
 */
export {};

const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
const secret = process.env.CRON_SECRET;

if (!secret) {
  console.error("CRON_SECRET is not set. Add it to .env.local (generate one with: openssl rand -hex 32).");
  process.exit(1);
}

const res = await fetch(`${base}/api/cron/daily`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
const body = await res.text();
console.log(`${res.status} ${body}`);
process.exit(res.ok ? 0 : 1);
