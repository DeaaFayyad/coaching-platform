import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("./src", import.meta.url));
const serverOnlyStub = fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": src,
      // `server-only` throws outside React Server Components; tests run in plain Node.
      "server-only": serverOnlyStub,
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "rls",
          // The in-process Postgres suite: RLS policies plus checks that seed data satisfies the real schema.
          include: ["tests/rls/**/*.test.ts", "tests/seed/**/*.test.ts", "tests/video/**/*.test.ts"],
          environment: "node",
          testTimeout: 60_000,
          hookTimeout: 120_000,
          // One in-process Postgres per file; keep it deterministic.
          fileParallelism: false,
        },
      },
    ],
  },
});
