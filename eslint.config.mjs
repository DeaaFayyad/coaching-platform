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
      "src/lib/invites/lookup.ts", // pre-login invite preview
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
