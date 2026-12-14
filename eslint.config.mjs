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
      "src/lib/milestones/award.ts", // milestones are found by code from a client's history; no end user may create one
      "src/lib/invites/lookup.ts", // pre-login invite preview
      "src/lib/notifications/service.ts", // creates notifications (no end-user INSERT policy exists, by design)
      "src/lib/safety/raise.ts", // raises attention flags from what a client submitted (clients can't see or write flags)
      "src/lib/ai/usage.ts", // appends to the AI usage log (no end-user INSERT policy exists, so a coach can't edit it)
      "src/lib/jobs/daily.ts", // the daily job has no signed-in user
      "src/lib/jobs/nudges.ts", // the hourly nudge job has no signed-in user; it reads only whether a client logged today
      "src/app/api/cron/daily/route.ts", // authenticated by CRON_SECRET, then hands over to the job
      "src/lib/video/store.ts", // video states, provider ids and deletions: no end user may write these (D-222). Callers authorise first.
      "src/lib/actions/demo.ts", // public demo only: signs a visitor in as one of the two seeded demo people
      "src/lib/demo/rate-limit.ts", // public demo only: counts requests in a table no end user can touch
      "src/lib/video/provider.ts", // hands the stand-in provider its private bucket in the public demo; callers authorise first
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
    // The browser's confirm, alert and prompt freeze the page, cannot be styled and stop automated tests in their tracks. Ask with
    // useConfirm / usePrompt (components/shared/confirm) and tell with a toast.
    files: ["src/**/*.{ts,tsx}", "e2e/**/*.ts", "scripts/**/*.ts"],
    rules: {
      "no-alert": "error",
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either" }],
      "jsx-a11y/no-autofocus": "warn",
    },
  },
  {
    // Dates reach people as DD/MM/YYYY (or "Tue 27/10"), never the database's ISO form. A value that looks like a date
    // may not be dropped into the page as it is: it goes through formatDMY and friends in lib/format/au.
    files: ["src/**/*.tsx"],
    ignores: ["src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXElement > JSXExpressionContainer > MemberExpression[property.name=/^(date|dateStr|day|log_date|logDate|measured_on|measuredOn|due_on|dueOn|performed_on|performedOn|taken_on|takenOn|achieved_on|achievedOn|week_start|weekStart|start_date|startDate|renewal_date|renewalDate|scoredOn|scored_on|loggedOn|effective_from|effectiveFrom)$/]",
          message: "Format dates for display (formatDMY, formatWeekdayDM in lib/format/au) instead of rendering the ISO value.",
        },
        {
          selector: "JSXElement > JSXExpressionContainer > Identifier[name=/^(date|dateStr|logDate|dueOn|takenOn|measuredOn|weekStart|startDate)$/]",
          message: "Format dates for display (formatDMY, formatWeekdayDM in lib/format/au) instead of rendering the ISO value.",
        },
        {
          selector: "JSXAttribute[name.name=/^(title|aria-label|alt|placeholder)$/] TemplateLiteral > MemberExpression[property.name=/^(date|dateStr|log_date|logDate|measured_on|due_on|dueOn|performed_on|taken_on|achieved_on|week_start|weekStart|start_date|startDate)$/]",
          message: "Format dates for display (formatDMY, formatWeekdayDM in lib/format/au) instead of putting the ISO value in a label.",
        },
      ],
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
