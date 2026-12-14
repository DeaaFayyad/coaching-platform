/**
 * Puts the public demo back to how it started: every demo person and what they made is deleted and seeded again, and all
 * uploads are removed. Run daily by .github/workflows/demo-reset.yml, and once when the demo is first set up.
 *
 *   npm run demo:reset        reads .env.demo (never .env.local) or the environment
 *
 * It refuses to run unless DEMO_MODE=1, DEMO_PROJECT_HOST names the project, and every account in it is made up.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";
import { DEMO_UPLOADS } from "../../src/lib/demo/constants";
import { createBucketStore, MOCK_BUCKET } from "../../src/lib/video/mock-store-supabase";
import { realAccounts, resetProblem } from "./guard";
import { seedSampleRequests } from "./sample-requests";
import { seedSampleVideo } from "./sample-video";

type Admin = SupabaseClient<Database>;

/** Buckets a visitor can put something in, and the most one file may be there. Exercise pictures are not uploads. */
const UPLOAD_BUCKETS: Record<string, number> = {
  "progress-photos": DEMO_UPLOADS.imageBytes,
  "message-attachments": DEMO_UPLOADS.imageBytes,
  branding: 1, // public, so nothing may be put there
  "session-media": DEMO_UPLOADS.mediaBytes,
  "request-media": DEMO_UPLOADS.mediaBytes,
  [MOCK_BUCKET]: DEMO_UPLOADS.recordingBytes,
};

async function emptyFolder(admin: Admin, bucket: string, folder = ""): Promise<number> {
  let removed = 0;
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100 });
    if (error) throw new Error(`listing ${bucket}: ${error.message}`);
    if (!data.length) return removed;
    const path = (name: string) => (folder ? `${folder}/${name}` : name);
    // Folders come back without an id.
    for (const sub of data.filter((o) => !o.id)) removed += await emptyFolder(admin, bucket, path(sub.name));
    const files = data.filter((o) => o.id).map((o) => path(o.name));
    if (files.length) {
      const gone = await admin.storage.from(bucket).remove(files);
      if (gone.error) throw new Error(`emptying ${bucket}: ${gone.error.message}`);
      removed += files.length;
    }
    if (data.length < 100) return removed;
  }
}

async function limitBuckets(admin: Admin): Promise<void> {
  const made = await admin.storage.createBucket(MOCK_BUCKET, { public: false });
  if (made.error && !/exist/i.test(made.error.message)) throw new Error(`creating ${MOCK_BUCKET}: ${made.error.message}`);
  for (const [name, fileSizeLimit] of Object.entries(UPLOAD_BUCKETS)) {
    const { data, error } = await admin.storage.getBucket(name);
    if (error) throw new Error(`reading ${name}: ${error.message}. Have the migrations been applied (npm run db:migrate)?`);
    const changed = await admin.storage.updateBucket(name, { public: data.public, fileSizeLimit, allowedMimeTypes: data.allowed_mime_types });
    if (changed.error) throw new Error(`limiting ${name}: ${changed.error.message}`);
  }
}

async function accountEmails(admin: Admin): Promise<(string | undefined)[]> {
  const emails: (string | undefined)[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listing accounts: ${error.message}`);
    emails.push(...data.users.map((u) => u.email));
    if (data.users.length < 200) return emails;
  }
}

async function main() {
  const problem = resetProblem(process.env);
  if (problem) throw new Error(problem);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const real = realAccounts(await accountEmails(admin));
  if (real > 0) throw new Error(`This project has ${real} account(s) that are not made up (@example.com). Nothing was changed: demo:reset only runs on a project that holds nothing but demo data.`);

  console.log("Limiting upload sizes and clearing uploads ...");
  await limitBuckets(admin);
  for (const bucket of Object.keys(UPLOAD_BUCKETS)) console.log(`  ${bucket}: ${await emptyFolder(admin, bucket)} file(s) removed`);

  // Nobody signs in to the demo with a password, so the seeded people get one that nobody knows.
  const env = { ...process.env, SEED_PASSWORD: randomBytes(24).toString("base64url") };
  const seed = spawnSync("npx", ["tsx", "scripts/seed/index.ts", "--reset"], { env, stdio: "inherit" });
  if (seed.status !== 0) throw new Error("The seed did not finish; the demo may be half empty. Run demo:reset again.");

  console.log("Adding sample requests and a sample video review ...");
  await seedSampleRequests(admin);
  await seedSampleVideo(admin, createBucketStore(admin, serviceKey));
  console.log("The demo is reset.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
