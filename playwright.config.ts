import { defineConfig, devices } from "@playwright/test";

// The specs sign in with the demo accounts, so they need the same SEED_PASSWORD the seed used.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: the specs that need a login skip themselves */
}

/**
 * E2E smoke tests need a real Supabase project (see README). They are skipped by `npm test`
 * and run with `npm run test:e2e`.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /coach.*\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /client.*\.spec\.ts/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
