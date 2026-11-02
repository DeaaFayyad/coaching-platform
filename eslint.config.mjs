import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // No client data in logs: app code goes through lib/logger (which scrubs), never console.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/logger.ts", "src/**/*.test.{ts,tsx}"],
    rules: {
      "no-console": "error",
    },
  },
  {
    // The service-role client bypasses RLS. It may only be imported by the files below (PLAN.md section 2).
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/lib/actions/auth.ts", // coach onboarding creates the profile
      "src/lib/actions/invites.ts", // invite acceptance
      "src/lib/account/delete.ts", // permanent account deletion removes storage objects, rows and the auth user
      "src/lib/invites/lookup.ts", // pre-login invite preview
      "src/lib/notifications/service.ts", // creates notifications (no end-user INSERT policy exists, by design)
      "src/lib/safety/raise.ts", // raises attention flags from what a client submitted (clients can't see or write flags)
      "src/lib/ai/usage.ts", // appends to the AI usage log (no end-user INSERT policy exists, so a coach can't edit it)
      "src/lib/jobs/daily.ts", // the daily job has no signed-in user
      "src/app/api/cron/daily/route.ts", // authenticated by CRON_SECRET, then hands over to the job
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/admin",
              message: "The service-role client bypasses RLS. Use the user-scoped client, or add this file to the allow-list in eslint.config.mjs on purpose.",
            },
          ],
        },
      ],
    },
  },
  {
    // AI can read, think and draft: it can never SEND. Nothing under lib/ai may import code that messages or notifies
    // a person, raises a flag, runs the job, or releases a digest, and (outside usage.ts) not the service-role client.
    // A test also walks the transitive import graph, since a lint rule alone can be routed around (D-095).
    files: ["src/lib/ai/**/*.{ts,tsx}"],
    ignores: ["src/lib/ai/usage.ts", "src/lib/ai/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "@/lib/supabase/admin", message: "AI code runs as the coach. Only lib/ai/usage.ts may hold the service-role client." }],
          patterns: [
            { group: ["@/lib/actions/*"], message: "AI must never call a server action that writes to people (messages, notifications, digests)." },
            { group: ["@/lib/notifications/*"], message: "AI must never notify or email anyone." },
            { group: ["@/lib/safety/raise"], message: "AI must never raise flags or notify; it may only suggest them." },
            { group: ["@/lib/jobs/*", "@/lib/digests/*"], message: "AI sits below the job and digest code, never above it." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/lib/ai/usage.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@/lib/actions/*", "@/lib/notifications/*", "@/lib/safety/raise", "@/lib/jobs/*", "@/lib/digests/*"], message: "usage.ts only appends to the usage log." }] }],
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either" }],
      "jsx-a11y/no-autofocus": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated / vendored
    "src/components/ui/**",
    "src/lib/db/types.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
