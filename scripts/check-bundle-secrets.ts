/**
 * Builds the app with recognisable FAKE secrets in the server environment, then fails if any of them (or any
 * server-only variable name or secret-shaped string) appears in the files sent to browsers.
 *
 *   npm run check:bundle
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { scanFile, type Leak } from "../src/lib/security/bundle-scan";

const canaries = {
  SUPABASE_SERVICE_ROLE_KEY: "canary-service-role-5b1e9c0d7a4f4e2a",
  ANTHROPIC_API_KEY: "canary-anthropic-8d2f6a1c3e9b4d70",
  RESEND_API_KEY: "canary-resend-4c7e1b9a2d6f8035",
  CRON_SECRET: "canary-cron-secret-0a9d3f7e1c5b2468",
  DATABASE_URL: "canary-database-url-6e4b8a2d0f1c9753",
};

const env = {
  ...process.env,
  ...canaries,
  NEXT_PUBLIC_SUPABASE_URL: "https://canary-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key-that-is-meant-to-be-public-0000",
  AI_PROVIDER: "mock",
};

console.log("Building with planted secrets…");
const build = spawnSync("npx", ["next", "build"], { env, stdio: "inherit" });
if (build.status !== 0) {
  console.error("The build failed, so the bundle could not be checked.");
  process.exit(build.status ?? 1);
}

const root = path.resolve(".next/static");
const files: string[] = [];
(function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|css|html|json|txt|map)$/.test(entry.name)) files.push(full);
  }
})(root);

const leaks: Leak[] = files.flatMap((f) => scanFile(path.relative(".next", f), fs.readFileSync(f, "utf8"), Object.values(canaries)));
console.log(`Scanned ${files.length} browser files.`);
if (leaks.length > 0) {
  console.error("\nSECRETS FOUND IN THE BROWSER BUNDLE:");
  for (const l of leaks) console.error(`  ${l.file}: ${l.what}`);
  process.exit(1);
}
console.log("No server secrets in the browser bundle.");
